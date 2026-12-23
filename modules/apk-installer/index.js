import { requireOptionalNativeModule } from "expo";

/**
 * Módulo nativo ApkInstaller (modules/apk-installer, só Android): instala o
 * APK da atualização pelo PackageInstaller, sem confirmação quando o Android
 * permite. null no Expo Go e onde o módulo não foi compilado: aí o app usa o
 * instalador comum (src/utils/appUpdater.js).
 */
export default requireOptionalNativeModule("ApkInstaller");
