import React from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';

export function StartupLoading({ error, retry }: { error?: string; retry?: () => void }) {
  return <View style={{ flex: 1, backgroundColor: '#fff', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
    <Image source={require('../../assets/logo.png')}
      style={{ width: 64, height: 64, borderRadius: 16, marginBottom: 18 }} resizeMode="contain" />
    {!error && <ActivityIndicator size="large" color="#5246e2" />}
    <Text style={{ marginTop: 14, fontSize: 14, color: '#64748b', fontWeight: '500', textAlign: 'center' }}>
      {error || 'Initializing DayAfterDay...'}
    </Text>
    {error && retry && <Pressable accessibilityRole="button" onPress={retry}
      style={{ marginTop: 16, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, backgroundColor: '#5246e2' }}>
      <Text style={{ color: '#fff', fontWeight: '700' }}>Retry</Text>
    </Pressable>}
  </View>;
}
