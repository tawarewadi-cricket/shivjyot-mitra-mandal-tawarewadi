import { ledgerRows } from './ledger-rows.js'

// OCR runs in the browser. Only the engine and language files are downloaded.
const ENGINE = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/'
let enginePromise
function loadEngine() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract)
  if (!enginePromise) {
    enginePromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = ENGINE + 'tesseract.min.js'
      script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR engine did not load.'))
      script.onerror = () => reject(new Error('Could not download OCR. Check your internet connection.'))
      document.head.append(script)
    }).catch(err => { enginePromise = null; throw err })
  }
  return enginePromise
}

export async function readListPhoto(file, language, progress) {
  let lang = language === 'mixed' ? 'eng+mar+hin' : language
  if (!/^[a-z]{3}(?:_[a-z0-9]+)?(?:\+[a-z]{3}(?:_[a-z0-9]+)?)*$/.test(lang)) {
    throw new Error('Enter valid Tesseract language codes, such as eng+guj.')
  }
  const engine = await loadEngine()
  let worker
  try {
    if (language === 'mixed') {
      let detector
      try {
        detector = await engine.createWorker('eng', 1, {
          workerPath: ENGINE + 'worker.min.js', legacyCore: true, legacyLang: true,
          logger: message => progress(message.status, message.progress), errorHandler: () => {}
        })
        const { data } = await detector.detect(file)
        lang = languagesForScript(data.script, data.script_confidence)
      } catch {
        // If script detection fails, continue with English, Marathi and Hindi.
      } finally {
        if (detector) await detector.terminate()
      }
    }
    worker = await engine.createWorker(lang, 1, {
      workerPath: ENGINE + 'worker.min.js',
      logger: message => progress(message.status, message.progress),
      errorHandler: () => {}
    })
    const { data } = await worker.recognize(file, { rotateAuto: true }, { text: true, tsv: true })
    const paired = ledgerRows(data.tsv)
    return { text: paired || data.text || '', paired: Boolean(paired) }
  } finally {
    if (worker) await worker.terminate()
  }
}

// Script detection cannot distinguish languages that share a script.
export function languagesForScript(script, confidence) {
  if (!Number.isFinite(Number(confidence)) || Number(confidence) < 2) return 'eng+mar+hin'
  const scripts = {
    Latin: 'eng', Devanagari: 'eng+mar+hin', Gujarati: 'eng+guj', Bengali: 'eng+ben',
    Gurmukhi: 'eng+pan', Kannada: 'eng+kan', Tamil: 'eng+tam', Telugu: 'eng+tel',
    Malayalam: 'eng+mal', Arabic: 'eng+ara+urd', Cyrillic: 'eng+rus', Han: 'eng+chi_sim',
    Hangul: 'eng+kor', Japanese: 'eng+jpn'
  }
  return scripts[script] || 'eng+mar+hin'
}

// Best effort for one name/item and one amount per line. Missing amounts stay blank.
export function parseList(text) {
  // Decimal digit blocks used by common Indian and other scripts.
  const zeros = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6,
    0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xf20, 0x1040, 0x17e0, 0xff10]
  const asciiDigits = String(text).replace(/\p{Nd}/gu, digit => {
    const code = digit.codePointAt(0)
    const zero = zeros.find(z => code >= z && code <= z + 9)
    return zero === undefined ? digit : String(code - zero)
  })
  const rows = []
  for (let line of asciiDigits.split(/\r?\n/)) {
    line = line.trim().replace(/^\s*\d{1,3}[.)]\s*/, '').replace(/^[|•\-\s]+|[|\s]+$/g, '')
    if (!line || /^(name|names|amount|total|sr\.?\s*no\.?|नाव|रक्कम|एकूण|एकुण)(\s|$)/i.test(line)) continue
    const amountOnly = line.match(/^(?:₹|Rs\.?|INR|रु\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:\/-|\/)?$/i)
    if (amountOnly && rows.length && !rows[rows.length - 1].amount) {
      rows[rows.length - 1].amount = amountOnly[1].replace(/,/g, '')
      continue
    }
    const match = line.match(/(?:\s|[|:–—])(?:₹|Rs\.?|INR|रु\.?|रुपये)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:\/-|\/|₹|Rs\.?)?\s*$/i)
    let name = match ? line.slice(0, match.index).replace(/[|:–—\-\s]+$/g, '').trim() : line
    let amount = match ? match[1].replace(/,/g, '') : ''
    if (!name && amount && rows.length && !rows[rows.length - 1].amount) {
      rows[rows.length - 1].amount = amount
      continue
    }
    if (!/\p{L}/u.test(name)) continue
    if (amount && (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > 9999999999.99)) amount = ''
    rows.push({ name, amount })
  }
  return rows
}
