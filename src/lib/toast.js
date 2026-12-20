export function toast(message, kind = 'info') {
  window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, kind, id: Math.random() } }));
}
