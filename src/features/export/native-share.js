// TradeLog — yerel uygulamada (Capacitor) dosya dışa aktarma (Aşama 3, Kart 3.3, TR-244).
//
// Android WebView'da <a download> / blob indirmesi çalışmaz (dosya kullanıcıya ulaşmaz). Yerelde dosya
// uygulamanın önbellek dizinine (@capacitor/filesystem, Directory.Cache) yazılır ve sistem paylaşım
// sayfası (@capacitor/share) açılır: kullanıcı Drive'a, Dosyalar'a, e-postaya… gönderir.
// Web'de bu modül hiç yüklenmez (çağıranlar isNativePlatform() ile ayırır; eklentiler dinamik import).
//
// Önbellek dosyası aynı adla (tarihli) her seferinde üzerine yazılır; Android önbelleği gerektiğinde
// kendisi temizler. Share'in FileProvider'ı android/app/src/main/res/xml/file_paths.xml → cache-path.

/**
 * Dosyayı önbelleğe yazıp paylaşım sayfasını açar.
 * @param {{ filename: string, data: string, encoding: 'utf8' | 'base64', title: string }} o
 *   encoding 'utf8': data metindir, UTF-8 olarak yazılır (JSON yedek: web'deki Blob ile bayt bayt aynı).
 *   encoding 'base64': data ikili dosyanın base64 hâlidir (Excel).
 * @returns {Promise<'shared' | 'canceled'>}
 */
export async function shareFileNative({ filename, data, encoding, title }) {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data,
    directory: Directory.Cache,
    ...(encoding === 'utf8' ? { encoding: Encoding.UTF8 } : {}),
  });
  try {
    await Share.share({ title, dialogTitle: title, files: [uri] });
  } catch (e) {
    // Android: kullanıcı paylaşım sayfasını kapatınca "Share canceled" ile reddedilir.
    if (/cancel/i.test(String(e && e.message || e))) return 'canceled';
    throw e;
  }
  return 'shared';
}
