import React, { useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, TextInput, View } from 'react-native';
import { colors, Icon, Label, s } from './ui';

interface SearchSelectProps {
  label: string;
  placeholder: string;
  value: string;
  options: string[];
  open: boolean;
  disabled?: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelect: (value: string) => void;
}

export function SearchSelect({
  label, placeholder, value, options, open, disabled = false, onOpen, onClose, onSelect,
}: SearchSelectProps) {
  const [query, setQuery] = useState('');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const matches = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return options.filter(option => option.toLocaleLowerCase().includes(search));
  }, [options, query]);

  const close = () => {
    setQuery('');
    onClose();
    Keyboard.dismiss();
  };

  return <View style={{ gap: 6 }}>
    <Label style={[s.small, { color: colors.ink }]}>{label}</Label>
    <View style={{
      flexDirection: 'row', alignItems: 'center', borderWidth: 1,
      borderColor: open ? colors.blue : colors.border, borderRadius: 12,
      backgroundColor: disabled ? colors.soft : colors.card, paddingHorizontal: 12,
    }}>
      <TextInput
        ref={input}
        accessibilityLabel={label}
        editable={!disabled}
        value={open ? query : value}
        placeholder={open && value ? value : placeholder}
        placeholderTextColor="#747b88"
        onFocus={() => { setQuery(''); onOpen(); }}
        onChangeText={text => { setQuery(text); if (!open) onOpen(); }}
        onSubmitEditing={close}
        returnKeyType="done"
        style={{ flex: 1, minHeight: 44, color: colors.ink, fontSize: 15, paddingVertical: 8 }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${open ? 'Close' : 'Open'} ${label} list`}
        disabled={disabled}
        onPress={() => {
          if (open) close();
          else { setQuery(''); onOpen(); input.current?.focus(); }
        }}
        hitSlop={8}
      ><Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} /></Pressable>
    </View>
    {open && !disabled && <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.card }}>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 220 }} keyboardDismissMode="on-drag">
        {matches.length ? matches.map(option => <Pressable
          key={option}
          accessibilityRole="button"
          accessibilityState={{ selected: option === value }}
          onPress={() => { onSelect(option); close(); }}
          style={({ pressed }) => ({
            paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1,
            borderBottomColor: colors.border,
            backgroundColor: pressed || option === value ? colors.pale : colors.card,
          })}
        ><Label style={{ color: colors.ink, fontSize: 15 }}>{option}</Label></Pressable>)
          : <View style={{ padding: 14 }}><Label style={s.muted}>No matches found.</Label></View>}
      </ScrollView>
    </View>}
  </View>;
}
