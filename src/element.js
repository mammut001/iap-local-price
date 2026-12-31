// <iap-price product="lifetime">$4.99</iap-price>
// Shows its own content first, then the price in the visitor's country. If anything fails, the content stays.

/** One request per address, shared by every price on the page. */
const requests = new Map();

function load(url) {
  let request = requests.get(url);
  if (!request) {
    request = fetch(url)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null); // Offline or blocked.
    requests.set(url, request);
  }
  return request;
}

// On a server there is no HTMLElement; importing this file there does nothing.
const Base = globalThis.HTMLElement ?? class {};

export class IapPrice extends Base {
  static observedAttributes = ['src', 'product', 'lang'];

  connectedCallback() {
    // The price goes into a shadow root, so the page's own HTML never changes and React can hydrate it.
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' }).append(document.createElement('slot'));
    this.update();
  }

  attributeChangedCallback() {
    if (this.shadowRoot) this.update();
  }

  async update() {
    const url = new URL(this.getAttribute('src') ?? '/api/price', document.baseURI);
    url.searchParams.set('lang', this.closest('[lang]')?.lang || navigator.language);
    this.wanted = url.href;
    const local = await load(url.href);
    if (this.wanted !== url.href) return; // The attributes changed in the meantime.
    const product = this.getAttribute('product');
    const text = product === null ? local?.countryName : local?.prices?.[product];
    this.shadowRoot.replaceChildren(text ?? document.createElement('slot'));
  }
}

if (globalThis.customElements && !customElements.get('iap-price')) customElements.define('iap-price', IapPrice);
