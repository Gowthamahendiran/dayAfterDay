import { StyleSheet, Platform } from 'react-native';

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  stickyHeader: {
    backgroundColor: '#ffffff',
    zIndex: 10,
  },
  headerInner: {
    width: '100%',
    maxWidth: 920,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 18 : 12,
    paddingBottom: 14,
    minHeight: Platform.OS === 'ios' ? 74 : 68,
  },
  headerTitle: {
    fontSize: 32,
    fontWeight: '800',
    color: '#0f172a',
    letterSpacing: -0.6,
  },
  scrollArea: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  scrollContent: {
    width: '100%',
    maxWidth: 920,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 40,
  },

  // Section layout (no outer card, separated by divider)
  sectionBlock: {
    paddingVertical: 4,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: '#e2e8f0',
    marginVertical: 22,
  },

  // Add Weight Today Section
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
    letterSpacing: -0.2,
  },
  inputActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 50,
  },
  inputBoxFocused: {
    borderColor: '#007aff',
  },
  inputBoxDisabled: {
    backgroundColor: '#f8fafc',
    borderColor: '#e2e8f0',
  },
  textInput: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '500',
    color: '#0f172a',
    paddingVertical: 0,
  },
  textInputDisabled: {
    color: '#94a3b8',
  },
  unitDivider: {
    width: 1,
    height: 22,
    backgroundColor: '#cbd5e1',
    marginHorizontal: 10,
  },
  unitLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#475569',
  },
  updateIconButton: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: '#007aff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateIconButtonDisabled: {
    backgroundColor: '#cbd5e1',
  },
  recordedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  recordedBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#047857',
  },

  // Weight History Header & Compact Icon Filters
  historyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  // Time Filter Pills (This Week / This Month / This Year)
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  filterPill: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: '#ebf3ff',
    borderColor: '#93c5fd',
  },
  filterPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748b',
  },
  filterPillTextActive: {
    color: '#007aff',
    fontWeight: '700',
  },

  // Sub-toolbar for List View / Grid View
  viewModeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  recordsCountText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748b',
  },
  viewToggleContainer: {
    flexDirection: 'row',
    backgroundColor: '#f1f5f9',
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  viewToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  viewToggleBtnActive: {
    backgroundColor: '#ffffff',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  viewToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748b',
  },
  viewToggleTextActive: {
    color: '#007aff',
    fontWeight: '700',
  },

  // Sort bar
  sortBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  sortLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sortLabelText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748b',
  },
  sortPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sortPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  sortPillActive: {
    backgroundColor: '#ebf3ff',
    borderColor: '#93c5fd',
  },
  sortPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748b',
  },
  sortPillTextActive: {
    color: '#007aff',
    fontWeight: '700',
  },

  // List View
  listContainer: {
    gap: 10,
  },
  listCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  listLeft: {
    flex: 1,
  },
  listDateText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 3,
  },
  listWeightText: {
    fontSize: 19,
    fontWeight: '800',
    color: '#0f172a',
  },
  listWeightUnit: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748b',
  },


  // Change Indicator Badge
  changeBadgeGreen: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: '#dcfce7',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  changeBadgeGreenText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#15803d',
  },
  changeBadgeNeutral: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  changeBadgeNeutralText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
  },

  // Empty, Loading & Error States
  centerStateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 16,
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
    marginTop: 14,
    marginBottom: 5,
    textAlign: 'center',
  },
  stateSubtitle: {
    fontSize: 13.5,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 20,
  },
  retryButton: {
    marginTop: 14,
    backgroundColor: '#007aff',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 12,
  },
  retryButtonText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
  },
});
