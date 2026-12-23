// Kart 3.3 — taklit Capacitor yerel kabuğu + eklenti köprüsü (Playwright).
//
// Gerçek Android kabuğu sayfa betiklerinden önce window.androidBridge ve window.Capacitor'ı
// enjekte eder; window.Capacitor.PluginHeaders yerel eklentilerin yöntemlerini listeler ve
// @capacitor/core registerPlugin bu yöntemleri cap.nativePromise / cap.nativeCallback'e yönlendirir.
// Burada aynı yüzeyi taklit ediyoruz: çağrılar window.__nativeCalls'a yazılır, sonuçlar
// window.__nativeResults['Eklenti.yöntem'] (değer ya da (seçenekler) => değer/Promise) ile verilir,
// olay dinleyicileri (App 'backButton') window.__fireNative(eklenti, olay, veri) ile tetiklenir.
// (tests/regression/platform.spec.mjs K31-02'deki yalın taklidin eklentili hâli.)

export const fakeNativeShellWithPlugins = () => {
  const headers = {
    Filesystem: [['writeFile', 'promise']],
    Share: [['share', 'promise']],
    Camera: [['takePhoto', 'promise'], ['chooseFromGallery', 'promise']],
    App: [['addListener', 'callback'], ['removeListener', 'promise'], ['minimizeApp', 'promise'], ['exitApp', 'promise']],
  };
  const calls = (window.__nativeCalls = []);
  const results = (window.__nativeResults = {
    'Filesystem.writeFile': o => ({ uri: 'file:///data/user/0/com.calojemax.tradelog/cache/' + o.path }),
    'Share.share': () => ({ activityType: '' }),
  });
  const listeners = {};
  let nextId = 1;
  window.__fireNative = (plugin, eventName, data) => {
    (listeners[plugin + '.' + eventName] || []).forEach(cb => cb(data));
    return (listeners[plugin + '.' + eventName] || []).length;
  };
  window.androidBridge = { postMessage() {} };
  window.Capacitor = {
    PluginHeaders: Object.entries(headers).map(([name, ms]) => ({ name, methods: ms.map(([n, rtype]) => ({ name: n, rtype })) })),
    nativePromise(plugin, method, options) {
      calls.push({ plugin, method, options });
      const r = results[plugin + '.' + method];
      try {
        return Promise.resolve(typeof r === 'function' ? r(options) : r);
      } catch (e) {
        return Promise.reject(e);
      }
    },
    nativeCallback(plugin, method, options, cb) {
      calls.push({ plugin, method, options });
      if (method === 'addListener') (listeners[plugin + '.' + options.eventName] ||= []).push(cb);
      return 'cb' + nextId++;
    },
  };
};

/** Taklit çağrı kaydı (seçenekler JSON'a dönüştürülerek). */
export const nativeCalls = (page, plugin, method) => page.evaluate(([p, m]) =>
  window.__nativeCalls.filter(c => (!p || c.plugin === p) && (!m || c.method === m)).map(c => JSON.parse(JSON.stringify(c))), [plugin, method]);
