import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type TextStyle, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

export const colors = {
  bg: '#f9f9fa', card: '#fafafa', ink: '#0c2148', muted: '#50545d',
  blue: '#064dcc', pale: '#e9ecfa', border: '#dedfe6', soft: '#f1f2f7',
  green: '#d7f5e3', greenInk: '#145a36', danger: '#b91c1c',
};
export type IconName = keyof typeof Ionicons.glyphMap;
export const Icon = ({ name, size = 21, color = colors.ink }: { name: IconName; size?: number; color?: string }) =>
  <Ionicons name={name} size={size} color={color} />;
export const Label = ({ children, style }: { children: React.ReactNode; style?: TextStyle | TextStyle[] }) =>
  <Text style={[s.text, style]}>{children}</Text>;
export const Title = ({ children }: { children: React.ReactNode }) => <Text style={s.title}>{children}</Text>;
export const Section = ({ children }: { children: React.ReactNode }) => <Text style={s.section}>{children}</Text>;
export const Row = ({ children, style }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[] }) =>
  <View style={[s.row, style]}>{children}</View>;
export const Card = ({ children, style }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[] }) =>
  <View style={[s.card, style]}>{children}</View>;
export const Badge = ({ children, green = false }: { children: React.ReactNode; green?: boolean }) =>
  <View style={[s.badge, green && { backgroundColor: colors.green }]}>
    <Text style={[s.badgeText, green && { color: colors.greenInk }]}>{children}</Text>
  </View>;
export function Button({ children, onPress, secondary = false, icon, disabled = false }: {
  children: React.ReactNode; onPress?: () => void; secondary?: boolean; icon?: IconName; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) =>
    [s.button, secondary && s.secondary, disabled && { opacity: 0.45 }, pressed && { opacity: 0.75 }]}>
    {icon && <Icon name={icon} size={18} color={secondary ? colors.ink : '#fff'} />}
    <Text style={[s.buttonText, secondary && { color: colors.ink }]}>{children}</Text>
  </Pressable>;
}
export function IconButton({ name, onPress, danger = false }: { name: IconName; onPress: () => void; danger?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onPress} style={s.iconButton}>
    <Icon name={name} color={danger ? colors.danger : colors.ink} />
  </Pressable>;
}
export function Header({ title, subtitle, back, right, onTitlePress }: {
  title: string; subtitle?: string; back?: () => void; right?: React.ReactNode; onTitlePress?: () => void;
}) {
  return <View style={s.header}>
    {back && <IconButton name="arrow-back" onPress={back} />}
    <View style={{ flex: 1, minWidth: 0 }}>
      {onTitlePress
        ? <Pressable accessibilityRole="button" accessibilityLabel={'Rename ' + title} onPress={onTitlePress}>
            <Title>{title}</Title>
          </Pressable>
        : <Title>{title}</Title>}
      {subtitle && <Label style={s.muted}>{subtitle}</Label>}
    </View>
    {right}
  </View>;
}
export function Page({ header, children, footer, contentStyle }: { header: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; contentStyle?: ViewStyle }) {
  const { width } = useWindowDimensions();
  return <View style={s.page}>
    {header}
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { width: '100%', maxWidth: 800, alignSelf: 'center' }, width < 360 && { paddingHorizontal: 12 }, contentStyle]}>
      {children}
    </ScrollView>
    {footer}
  </View>;
}
export const Footer = ({ children }: { children: React.ReactNode }) => <View style={s.footer}>{children}</View>;
export const Divider = () => <View style={s.divider} />;
export const Chart = ({ weight = false }: { weight?: boolean }) => {
  const points = weight ? [[0, 75], [45, 70], [90, 56], [135, 62], [180, 48], [225, 53], [270, 44], [315, 35]]
    : [[0, 90], [52, 90], [104, 56], [156, 56], [208, 56], [260, 23]];
  const maxX = weight ? 315 : 260;
  const path = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  return <View style={s.chart}>
    <Svg width="100%" height={112} viewBox={`-30 0 ${maxX + 42} 112`} preserveAspectRatio="none">
      {[23, 56, 90].map(y => <Line key={y} x1={0} y1={y} x2={maxX} y2={y} stroke={colors.border} strokeWidth={1} />)}
      {(weight ? ['72', '69', '66'] : ['25', '22.5', '20']).map((v, i) =>
        <SvgText key={v} x={-25} y={[26, 59, 93][i]} fontSize={10} fill={colors.muted}>{v}</SvgText>)}
      {weight && <Line x1={0} y1={23} x2={maxX} y2={23} stroke={colors.blue} strokeDasharray="3 4" opacity={0.6} />}
      <Path d={`${path} L${maxX},90 L0,90 Z`} fill="#e5eaff" />
      <Path d={path} stroke={colors.blue} strokeWidth={2.5} fill="none" />
      {points.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={3.2} stroke={colors.blue} strokeWidth={2} fill={i === points.length - 1 ? colors.blue : '#fff'} />)}
    </Svg>
    <Row style={{ justifyContent: 'space-between', paddingHorizontal: 8 }}>
      {(weight ? ['Nov', 'Dec'] : ['16 Nov', '30 Nov', '21 Dec']).map(t => <Label key={t} style={s.small}>{t}</Label>)}
    </Row>
  </View>;
};
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  homeHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  content: { padding: 16, paddingBottom: 24, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: 1, borderColor: colors.border },
  title: { color: colors.ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.5 },
  text: { color: colors.ink, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  small: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  strong: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  section: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 16, gap: 10, elevation: 1, shadowColor: '#13284a', shadowOpacity: 0.04, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
  badge: { backgroundColor: colors.pale, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, alignSelf: 'center' },
  badgeText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: colors.blue, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 42 },
  secondary: { backgroundColor: colors.pale },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  iconButton: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  footer: { padding: 16, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  divider: { height: 1, backgroundColor: colors.border },
  chart: { backgroundColor: colors.soft, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 10 },
});
