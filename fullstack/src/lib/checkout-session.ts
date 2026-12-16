// Logout must work immediately, even before the checkout code has loaded.
export const checkoutPrefix = "yonk-checkout:";

export function clearCheckoutStorage() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(checkoutPrefix)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage may be disabled by the browser.
  }
}
