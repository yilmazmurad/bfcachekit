[English](README.md) | Türkçe

# bfcachekit

`bfcachekit`, tarayıcıdaki **geri/ileri önbelleği (bfcache)** için küçük, çalışma zamanı bağımlılığı olmayan bir TypeScript araç setidir.

## bfcache nedir ve neden önemlidir

Kullanıcı bir sayfadan ayrılıp sonra Geri veya İleri tuşuna bastığında tarayıcı, sayfayı yeniden yüklemek yerine dondurulmuş haliyle geri/ileri önbelleğinden geri getirebilir. Bu geri yükleme neredeyse anlıktır: JavaScript yığını, DOM ve kaydırma konumu olduğu gibi döner.

Sayfalar şu durumlarda uygunluğunu kaybeder:

- `unload` dinleyicileri
- açık `WebSocket`, `BroadcastChannel`, WebRTC veya IndexedDB bağlantıları
- `Cache-Control: no-store` yanıtları
- dondurma anında süren ağ işleri

Chromium, engellenen bir geri yüklemeyi `PerformanceNavigationTiming.notRestoredReasons` ile açıklayabilir. `bfcachekit` bu ağacı normalize eder, raporlar ve sık görülen engelleyici kaynakları askıya almaya yardım eder.

## Özellikler

- Kalıcı `pageshow` / `pagehide` için `onRestore()` / `onPageHide()`
- `wasRestored()` ve `getNavigationType()` (`navigate` | `reload` | `back_forward` | `prerender` | `restore`)
- Çerçeve yolu, maskeleme, kategoriler ve İngilizce ipuçlarıyla tipli `getNotRestoredReasons()`
- `sendBeacon` ve `fetch` keepalive yedekli `reportNotRestoredReasons()`
- `auditPage()` ve isteğe bağlı `installListenerTracker()`
- `managedWebSocket()`, `managedBroadcastChannel()`, `managedIndexedDB()` ve `suspendable()`
- `bfcachekit/react` alt yolunda React kancaları
- SSR uyumu: `window` yokken tüm dışa aktarımlar no-op veya desteklenmiyor sonucu döner

## Kurulum

Yalnızca GitHub üzerinden kurun:

```bash
npm install github:yilmazmurad/bfcachekit
```

Paket, git kurulumunda `prepare` betiği ile kendini derler.

## Kullanım

### Yaşam döngüsü

```ts
import { getNavigationType, onPageHide, onRestore, wasRestored } from 'bfcachekit';

onPageHide(() => {
  // Sayfa bfcache'e giriyor. Bağlantıları burada kapatın.
});

onRestore(() => {
  // Sayfa bfcache'ten döndü. Yeniden bağlanın.
  console.log(wasRestored(), getNavigationType());
});
```

### Geri yüklenmeme nedenlerini okuma

```ts
import { getNotRestoredReasons } from 'bfcachekit';

const result = getNotRestoredReasons();
if (!result.supported) {
  console.log('notRestoredReasons bu tarayıcıda yok');
} else {
  console.log(result.flattened);
  console.log(result.summarize());
}
```

Hem güncel `{ reason }` nesne biçimi hem de eski `blocked` / düz metin neden biçimi desteklenir. API yoksa `{ supported: false, ... }` döner.

### Engellenen geri yüklemeleri raporlama

```ts
import { reportNotRestoredReasons } from 'bfcachekit';

reportNotRestoredReasons({
  endpoint: '/bfcache-report',
  sampleRate: 0.2,
  onReport(report) {
    console.log(report);
  },
});
```

Rapor, geri yüklenmeyen bir `back_forward` gezintisinden sonra gönderilir. URL'ler varsayılan olarak sansürlenir (sorgu ve hash silinir). Tam URL için `includeUrls: true` kullanın.

Örnek toplayıcı:

```js
// POST /bfcache-report
export default async function handler(request) {
  const report = await request.json();
  console.log(report.reasons);
  return new Response(null, { status: 204 });
}
```

### Sayfayı denetleme

```ts
import { auditPage, installListenerTracker } from 'bfcachekit';

installListenerTracker();
console.log(auditPage());
```

`auditPage()` yalnızca JavaScript'in ucuza görebildiği sinyalleri inceler:

- `window.onunload` / `window.onbeforeunload`
- `installListenerTracker()` sonrası kaydedilen `unload` / `beforeunload` dinleyicileri
- bu kütüphanenin yönetilen yardımcılarıyla açılan kaynaklar
- varsa mevcut gezinti kaydındaki `notRestoredReasons`

Belge `Cache-Control` başlığını okumak için HEAD isteği **göndermez**. Bu başlık `PerformanceNavigationTiming` üzerinde yoktur. Sunucu günlüklerine veya `response-cache-control-no-store` raporuna bakın.

### Kaynakları otomatik askıya alma

```ts
import {
  managedBroadcastChannel,
  managedIndexedDB,
  managedWebSocket,
  suspendable,
} from 'bfcachekit';

const socket = managedWebSocket(() => `wss://example.com/live?ts=${Date.now()}`, {
  queueWhileSuspended: true,
});
socket.onmessage = (event) => console.log(event.data);
socket.send('hello');

const channel = managedBroadcastChannel('presence');
channel.postMessage({ type: 'join' });

const db = managedIndexedDB('app', 1, (database) => {
  database.createObjectStore('items');
});
await db.open();

const media = suspendable({
  suspend: () => {
    /* oynatıcıları duraklatın */
  },
  resume: () => {
    /* bfcache sonrası geri yükleyin */
  },
});
```

Yönetilen yardımcılar kalıcı `pagehide` sırasında kapanır, kalıcı `pageshow` sırasında geri gelir. IndexedDB bir sonraki `open()` çağrısında tembel açılır ve `versionchange` olayında da kapanır.

### React

```tsx
import {
  useBfcacheRestore,
  useManagedWebSocket,
  useNotRestoredReasons,
  useWasRestored,
} from 'bfcachekit/react';

export function LivePanel() {
  const restored = useWasRestored();
  const reasons = useNotRestoredReasons();
  const socket = useManagedWebSocket(() => 'wss://example.com/live');

  useBfcacheRestore(() => {
    socket?.reconnect();
  });

  return (
    <p>
      restored={String(restored)} reasons={reasons.flattened.length}
    </p>
  );
}
```

`react` isteğe bağlı peer bağımlılıktır (`>=18`).

## API başvurusu

### Yaşam döngüsü

| Dışa aktarım          | Açıklama                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `onRestore(cb)`       | `event.persisted` true olan `pageshow` olayına abone olur. Abonelikten çıkma fonksiyonu döner.                |
| `onPageHide(cb)`      | `event.persisted` true olan `pagehide` olayına abone olur. Abonelikten çıkma fonksiyonu döner.                |
| `wasRestored()`       | Geçerli görünüm bfcache'ten geri yüklendiyse `true`.                                                          |
| `getNavigationType()` | bfcache geri yüklemesinden sonra `restore`; aksi halde `navigate`, `reload`, `back_forward` veya `prerender`. |

### Tanılama

| Dışa aktarım                        | Açıklama                                                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `getNotRestoredReasons()`           | Normalize ağaç, çerçeve yolu/url/src/id/name ile düz neden listesi, `masked` ve `summarize()`.                  |
| `reportNotRestoredReasons(options)` | Engellenen geçmiş gezintisinden sonra kompakt JSON rapor gönderir.                                              |
| `auditPage()`                       | Ucuz, JS ile görülebilen engeller için çalışma zamanı denetimi.                                                 |
| `installListenerTracker()`          | `auditPage()` unload dinleyicilerini görebilsin diye `window.addEventListener` / `removeEventListener` yamalar. |

`summarize()` nedenleri `unload-handler`, `network`, `websocket`, `broadcastchannel`, `indexeddb`, `cache-control-no-store`, `webrtc`, `masked` ve `other` gruplarına ayırır.

### Kaynaklar

| Dışa aktarım                                 | Açıklama                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| `suspendable({ suspend, resume })`           | Genel pagehide/pageshow ilkesi.                                            |
| `managedWebSocket(urlFactory, opts?)`        | Geri yüklemede yeniden bağlanır. Askıdayken isteğe bağlı gönderim kuyruğu. |
| `managedBroadcastChannel(name)`              | Gizlenince kapanır, geri yüklemede yeniden oluşur, dinleyicileri bağlar.   |
| `managedIndexedDB(name, version?, upgrade?)` | Gizlenme ve `versionchange` sırasında kapanır, tembel yeniden açılır.      |

### React

| Dışa aktarım                             | Açıklama                                          |
| ---------------------------------------- | ------------------------------------------------- |
| `useBfcacheRestore(cb)`                  | bfcache geri yüklemesinden sonra `cb` çalıştırır. |
| `usePageHide(cb)`                        | Sayfa bfcache'e dondurulunca `cb` çalıştırır.     |
| `useWasRestored()`                       | Geri yükleme durumuna abone olur.                 |
| `useNotRestoredReasons()`                | Güncel normalize neden nesnesini döner.           |
| `useManagedWebSocket(urlFactory, opts?)` | Bileşen ömrü boyunca yönetilen soket oluşturur.   |

## Tarayıcı desteği

- `persisted` bilgili `pageshow` / `pagehide` modern tarayıcılarda çalışır.
- `PerformanceNavigationTiming.notRestoredReasons` **yalnızca Chromium** içindir. Diğer tarayıcılar desteklenmiyor işaretini döner.
- Neden metinleri değişebilir. Tek bir jetona bağlanmak yerine `category` ve `summarize()` kullanın.
- Çapraz köken iframe'ler maskelenir: çocuk nedenleri `null` olabilir, üst çerçeve çoğu zaman `masked` bildirir.

## Test

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

## Lisans

MIT © Murat Yılmaz
