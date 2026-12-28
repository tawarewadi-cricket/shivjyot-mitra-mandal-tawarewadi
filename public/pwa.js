if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
let installPrompt
const installButton = document.querySelector('#install-app')
const installHelp = document.querySelector('#install-help')
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  installPrompt = event
})
installButton?.addEventListener('click', async () => {
  if (installPrompt) {
    await installPrompt.prompt()
    installPrompt = null
  } else installHelp?.showModal()
})
document.querySelector('#close-install-help')?.addEventListener('click', () => installHelp.close())
window.addEventListener('appinstalled', () => { installPrompt = null; if (installButton) installButton.hidden = true })
if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) {
  if (installButton) installButton.hidden = true
}
