import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { getCategoryEmoji } from '../utils/categories';

interface Props {
  name: string;
  imageUri?: string;
  category?: string;
  onEdit?: () => void;
}

export function ProductThumbnail({ name, imageUri, category, onEdit }: Props) {
  const { theme } = useTheme();
  return (
    <TouchableOpacity
      accessibilityLabel={onEdit ? `Edit ${name}` : name}
      accessibilityRole={onEdit ? 'button' : 'image'}
      disabled={!onEdit}
      onPress={onEdit}
      style={[styles.thumbnail, { backgroundColor: theme.chip }]}
    >
      {imageUri ? (
        <Image source={{ uri: imageUri }} style={styles.image} />
      ) : (
        <Text allowFontScaling={false} style={{ fontSize: 24 }}>{getCategoryEmoji(category)}</Text>
      )}
      {onEdit && (
        <View style={[styles.badge, { backgroundColor: theme.accent, borderColor: theme.card }]}>
          <Text allowFontScaling={false} style={[styles.pencil, { color: theme.accentText }]}>✎</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  thumbnail: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  image: { width: 48, height: 48, borderRadius: 10 },
  badge: {
    position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11,
    borderWidth: 1.5, justifyContent: 'center', alignItems: 'center',
  },
  pencil: { fontSize: 14, fontWeight: '700', includeFontPadding: false },
});
