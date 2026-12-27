import React from 'react';
import { View } from 'react-native';
import { Button, colors, Icon, Label, s } from '../fitness/ui';

export function GymEmptyState({ title, description, onAdd }: {
  title: string; description: string; onAdd: () => void;
}) {
  return <View style={{ alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 28 }}>
    <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: colors.pale,
      alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="barbell-outline" size={28} color={colors.blue} />
    </View>
    <Label style={[s.strong, { textAlign: 'center' }]}>{title}</Label>
    <Label style={[s.muted, { textAlign: 'center' }]}>{description}</Label>
    <Button icon="add" onPress={onAdd}>Workout</Button>
  </View>;
}
