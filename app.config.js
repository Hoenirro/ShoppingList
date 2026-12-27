import 'dotenv/config';

// Mobile Ads initializes before the Expo launcher, even when JS uses test banners.
// Both the dev client and the standalone preview use Google's sample app ID.
const androidAdsAppId = ['development', 'preview'].includes(process.env.EAS_BUILD_PROFILE)
  ? 'ca-app-pub-3940256099942544~3347511713'
  : process.env.ADMOB_APP_ID?.trim();

if (process.env.EAS_BUILD_PLATFORM === 'android' && !/^ca-app-pub-\d{16}~\d{10}$/.test(androidAdsAppId ?? '')) {
  throw new Error('Set ADMOB_APP_ID in the EAS build environment to the Android AdMob app ID (with ~). An ad unit ID (with /) cannot initialize the SDK.');
}

export default {
  expo: {
    name: "ShoppingList",
    slug: "shoppinglist",
    owner: "jorgeos",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    newArchEnabled: true,
    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#F2F7F4",
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.jorgeoviedo.shoppinglist",
      infoPlist: {
        CFBundleDocumentTypes: [
          {
            CFBundleTypeName: "Shopping List",
            CFBundleTypeRole: "Editor",
            LSItemContentTypes: ["com.shoppinglist.shoplist"],
            LSHandlerRank: "Owner",
          },
        ],
        UTExportedTypeDeclarations: [
          {
            UTTypeIdentifier: "com.shoppinglist.shoplist",
            UTTypeDescription: "Shopping List",
            UTTypeConformsTo: ["public.data", "public.content"],
            UTTypeTagSpecification: {
              "public.filename-extension": ["shoplist"],
              "public.mime-type": "application/octet-stream",
            },
          },
        ],
      },
    },
    android: {
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#F2F7F4",
      },
      package: "com.jorgeoviedo.shoppinglist",
      softwareKeyboardLayoutMode: "resize",
      intentFilters: [
        {
          action: "VIEW",
          category: ["DEFAULT", "BROWSABLE"],
          data: [
            { scheme: "content", mimeType: "application/octet-stream" },
            { scheme: "content", mimeType: "application/json" },
            { scheme: "content", mimeType: "application/vnd.shoplist+json" },
          ],
        },
        {
          action: "SEND",
          category: ["DEFAULT"],
          data: [
            { mimeType: "application/octet-stream" },
            { mimeType: "application/json" },
            { mimeType: "application/vnd.shoplist+json" },
          ],
        },
      ],
      permissions: ["android.permission.CAMERA", "android.permission.INTERNET"],
      blockedPermissions: [
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.READ_MEDIA_AUDIO",
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VIDEO",
        "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
        "android.permission.RECORD_AUDIO",
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.VIBRATE",
      ],
    },
    web: {
      favicon: "./assets/favicon.png",
    },
    plugins: [
      "expo-file-system",
      [
        "expo-image-picker",
        {
          microphonePermission: false,
          photosPermission: "Allow Shopping List to access your photos.",
          cameraPermission: "Allow Shopping List to use your camera to take product photos.",
        },
      ],
      [
        "react-native-google-mobile-ads",
        {
          androidAppId: androidAdsAppId,
          iosAppId: process.env.ADMOB_IOS_APP_ID,
        },
      ],
    ],
    extra: {
      eas: {
        projectId: process.env.EAS_PROJECT_ID,
      },
    },
  },
};
