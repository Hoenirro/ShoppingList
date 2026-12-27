import React, { createContext, useContext, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import mobileAds, { AdsConsent, BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';

const AdsContext = createContext({ enabled: false, privacyRequired: false, showPrivacy: () => {} });
export const useAds = () => useContext(AdsContext);

export function AdsProvider({ children }: React.PropsWithChildren) {
  const [enabled, setEnabled] = useState(false);
  const [privacyRequired, setPrivacyRequired] = useState(false);

  async function refresh(showOptions: boolean) {
    const info = await (showOptions ? AdsConsent.showPrivacyOptionsForm() : AdsConsent.gatherConsent())
      .catch(() => {
        if (showOptions) Alert.alert('Privacy options unavailable', 'Please try again later.');
        return AdsConsent.getConsentInfo();
      });
    setPrivacyRequired(info.privacyOptionsRequirementStatus === 'REQUIRED');
    if (info.canRequestAds) await mobileAds().initialize();
    setEnabled(info.canRequestAds);
  }

  useEffect(() => { refresh(false).catch(() => setEnabled(false)); }, []);
  return (
    <AdsContext.Provider value={{ enabled, privacyRequired, showPrivacy: () => {
      refresh(true).catch(() => setEnabled(false));
    } }}>
      {children}
    </AdsContext.Provider>
  );
}

// Standalone previews run a release bundle with __DEV__ disabled.
export const USE_TEST_ADS = __DEV__ || process.env.EXPO_PUBLIC_USE_TEST_ADS === 'true';
const unitId = USE_TEST_ADS ? TestIds.BANNER : process.env.EXPO_PUBLIC_ADMOB_BANNER_ID;

export function ShoppingBanner() {
  const { enabled } = useAds();
  const { bottom } = useSafeAreaInsets();
  if (!enabled || !unitId) return null;
  return (
    <View style={{ alignItems: 'center', minHeight: 54 + bottom, paddingBottom: bottom }}>
      <BannerAd unitId={unitId} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }} />
    </View>
  );
}
