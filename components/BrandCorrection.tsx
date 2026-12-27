import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { cleanName } from '../utils/dictionary';

export function BrandCorrection({ typed, suggested, keep, toggle }: {
  typed: string; suggested: string; keep: boolean; toggle: () => void;
}) {
  const { theme } = useTheme();
  if (!typed.trim() || suggested === 'no-brand' || cleanName(typed) === suggested) return null;
  return (
    <TouchableOpacity accessibilityRole="button" onPress={toggle}
      style={{ paddingVertical: 8, minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: theme.textMuted, fontSize: 14 }}>
        {keep ? 'Keeping “' + cleanName(typed) + '”. ' : 'Saving as “' + suggested + '”. '}
        <Text style={{ fontWeight: '700', color: theme.accent }}>
          {keep ? 'Use “' + suggested + '”' : 'Keep my spelling'}
        </Text>
      </Text>
    </TouchableOpacity>
  );
}
