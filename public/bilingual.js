const labels = {
  'Home': 'मुख्यपृष्ठ', 'Photos': 'फोटो', 'Admin': 'प्रशासन',
  'Photos & Videos': 'फोटो आणि व्हिडिओ', 'Create folder': 'फोल्डर तयार करा',
  '← All photo folders': 'सर्व फोटो फोल्डर', '← All folders': 'सर्व फोल्डर',
  'Money received': 'जमा रक्कम', 'Money spent': 'खर्च केलेली रक्कम', 'Paid personally': 'स्वतःच्या पैशातून दिलेले',
  'Collections': 'जमा रक्कम', 'Expenses': 'खर्च', 'Own Expenses': 'स्वखर्च',
  'Folder summary': 'फोल्डरचा सारांश', 'Total Collections': 'एकूण जमा', 'Total Expenses': 'एकूण खर्च',
  'Remaining Balance': 'शिल्लक रक्कम', 'Own Expenses · Pending': 'स्वखर्च · प्रलंबित',
  'Folders': 'फोल्डर', 'Folder': 'फोल्डर', 'Admin login': 'प्रशासन प्रवेश',
  'Add entries': 'नोंदी जोडा',
  'Read list from photo': 'फोटोमधून यादी वाचा', 'Saved entries': 'जतन केलेल्या नोंदी',
  'Save entries': 'नोंदी जतन करा', 'Undo entries': 'नोंदी रद्द करा', 'Sign in': 'प्रवेश करा',
  'Edit': 'बदला', 'Edit entry': 'नोंद बदला',
  'Save changes': 'बदल जतन करा', 'Cancel': 'रद्द करा', 'Move': 'स्थलांतर करा',
  'Move own expense': 'स्वखर्चाचे स्थलांतर करा', 'Move entry': 'नोंद स्थलांतरित करा',
  'Delete photo': 'फोटो हटवा', 'Delete video': 'व्हिडिओ हटवा', 'Remove photo': 'फोटो काढा',
  'Use this text for entry boxes': 'हा मजकूर नोंदींसाठी वापरा', 'Try again': 'पुन्हा प्रयत्न करा'
  , 'Delete all data': 'सर्व डेटा हटवा', "Delete all folders' data": 'सर्व फोल्डरमधील डेटा हटवा',
  'Delete folder data': 'फोल्डरमधील डेटा हटवा'
}

export function bilingual(root) {
  for (const node of root.querySelectorAll('h1,h2,h3,button,nav a,.pill,.summary-card span')) {
    if (node.childElementCount || node.dataset.noTranslate !== undefined) continue
    const english = node.textContent.trim()
    if (Object.hasOwn(labels, english)) {
      const marathi = document.createElement('span')
      marathi.className = 'marathi-label'
      marathi.lang = 'mr'
      marathi.textContent = labels[english]
      node.replaceChildren(document.createTextNode(english + ' / '), marathi)
    }
  }
}
