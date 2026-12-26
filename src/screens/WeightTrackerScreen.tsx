import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  AppState,
  AppStateStatus,
} from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import Svg, { Rect, Path, Circle, Line } from 'react-native-svg';
import { UserRecord } from '../services/authService';
import { useWeights } from '../context/WeightContext';
import {
  WeightHistoryItem,
  WeightViewMode,
  WeightHistoryFilter,
  WeightSortOption,
} from '../types/weight';
import { formatLocalDate, formatDisplayDateWithDay } from '../utils/dateUtils';
import { WeightChart } from '../components/WeightChart';
import { Toast } from '../components/Toast';
import { styles } from '../styles/weightTracker.styles';

interface WeightTrackerScreenProps {
  user: UserRecord | null;
}

const ScaleIllustration: React.FC = () => (
  <Svg width={64} height={64} viewBox="0 0 64 64" fill="none">
    <Rect
      x={10}
      y={10}
      width={44}
      height={44}
      rx={12}
      fill="#eff6ff"
      stroke="#60a5fa"
      strokeWidth={2}
    />
    <Path
      d="M22 22C24.5 18 28 16.5 32 16.5C36 16.5 39.5 18 42 22L38.5 27.5C36.8 25.5 34.5 24.5 32 24.5C29.5 24.5 27.2 25.5 25.5 27.5L22 22Z"
      fill="#ffffff"
      stroke="#60a5fa"
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
    <Line
      x1={32}
      y1={24.5}
      x2={36}
      y2={19}
      stroke="#60a5fa"
      strokeWidth={1.8}
      strokeLinecap="round"
    />
    <Circle cx={32} cy={24.5} r={1.8} fill="#60a5fa" />
  </Svg>
);

export const WeightTrackerScreen: React.FC<WeightTrackerScreenProps> = ({ user }) => {
  const { history, loading, error: loadError, addWeight, refreshWeights } = useWeights();

  const [todayStr, setTodayStr] = useState<string>(() => formatLocalDate(new Date()));
  const [weightInput, setWeightInput] = useState<string>('');
  const [isInputFocused, setIsInputFocused] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<WeightViewMode>('list');
  const [selectedFilter, setSelectedFilter] = useState<WeightHistoryFilter>('week');
  const [sortBy, setSortBy] = useState<WeightSortOption>('newest');
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(
    null
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshWeights();
    } finally {
      setRefreshing(false);
    }
  }, [refreshWeights]);

  // Re-check local date when app returns to foreground (re-enables Update on the next day)
  useEffect(() => {
    const syncDate = () => {
      const latestToday = formatLocalDate(new Date());
      setTodayStr((prev) => (prev !== latestToday ? latestToday : prev));
    };

    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        syncDate();
      }
    });

    const intervalId = setInterval(syncDate, 60 * 1000);
    return () => {
      sub.remove();
      clearInterval(intervalId);
    };
  }, []);

  const handleWeightChange = (text: string) => {
    const digitsAndDot = text.replace(/[^0-9.]/g, '');
    const parts = digitsAndDot.split('.');
    const sanitized =
      parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : digitsAndDot;
    setWeightInput(sanitized);
  };

  const todayRecord = useMemo(
    () => history.find((item) => item.date === todayStr) || null,
    [history, todayStr]
  );

  const filteredHistory = useMemo(() => {
    const [year, month, day] = todayStr.split('-').map(Number);
    const reference = new Date(year, month - 1, day, 12, 0, 0);

    let startStr = '';
    let endStr = '';

    if (selectedFilter === 'week') {
      const sunday = new Date(reference);
      sunday.setDate(reference.getDate() - reference.getDay());
      const saturday = new Date(sunday);
      saturday.setDate(sunday.getDate() + 6);
      startStr = formatLocalDate(sunday);
      endStr = formatLocalDate(saturday);
    } else if (selectedFilter === 'month') {
      const firstDay = new Date(year, month - 1, 1, 12, 0, 0);
      const lastDay = new Date(year, month, 0, 12, 0, 0);
      startStr = formatLocalDate(firstDay);
      endStr = formatLocalDate(lastDay);
    } else {
      startStr = `${year}-01-01`;
      endStr = `${year}-12-31`;
    }

    return history.filter((item) => item.date >= startStr && item.date <= endStr);
  }, [history, selectedFilter, todayStr]);

  const chartHistory = useMemo(
    () => [...filteredHistory].sort((a, b) => a.date.localeCompare(b.date)),
    [filteredHistory]
  );

  const sortedHistory = useMemo(() => {
    const items = [...filteredHistory];
    switch (sortBy) {
      case 'oldest':
        return items.sort((a, b) => a.date.localeCompare(b.date));
      case 'weight-desc':
        return items.sort((a, b) => b.weight - a.weight || b.date.localeCompare(a.date));
      case 'weight-asc':
        return items.sort((a, b) => a.weight - b.weight || b.date.localeCompare(a.date));
      case 'newest':
      default:
        return items.sort((a, b) => b.date.localeCompare(a.date));
    }
  }, [filteredHistory, sortBy]);

  const hasUpdatedToday = todayRecord !== null;
  const isUpdateDisabled = hasUpdatedToday || submitting;

  const handleUpdateWeight = async () => {
    if (!user?.userId || isUpdateDisabled) return;

    const currentToday = formatLocalDate(new Date());
    if (currentToday !== todayStr) {
      setTodayStr(currentToday);
    }

    const trimmed = weightInput.trim();
    const parsed = Number(trimmed);
    if (!trimmed || !/^\d+(\.\d+)?$/.test(trimmed) || Number.isNaN(parsed) || parsed < 40 || parsed > 150) {
      setToast({
        message: 'please enter a valid weight',
        type: 'error',
      });
      return;
    }

    setSubmitting(true);
    try {
      await addWeight(parsed, currentToday);
      setWeightInput('');
      setToast({
        message: `Weight recorded for today (${Number(parsed.toFixed(2))} kg).`,
        type: 'success',
      });
    } catch (err: any) {
      console.error('[WeightTrackerScreen] Failed to save weight:', err);
      setToast({
        message: err?.message || 'Failed to update weight. Please try again.',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const renderChangeIndicator = (item: WeightHistoryItem) => {
    if (item.trend === 'up' && item.change !== null) {
      return (
        <View style={styles.changeBadgeGreen}>
          <Ionicons name="arrow-up" size={13} color="#15803d" />
          <Text style={styles.changeBadgeGreenText}>
            +{item.change} kg • Increased
          </Text>
        </View>
      );
    }

    if (item.trend === 'down' && item.change !== null) {
      return (
        <View style={styles.changeBadgeGreen}>
          <Ionicons name="arrow-down" size={13} color="#15803d" />
          <Text style={styles.changeBadgeGreenText}>
            {item.change} kg • Decreased
          </Text>
        </View>
      );
    }

    if (item.trend === 'same') {
      return (
        <View style={styles.changeBadgeNeutral}>
          <Ionicons name="remove" size={13} color="#475569" />
          <Text style={styles.changeBadgeNeutralText}>0 kg • No change</Text>
        </View>
      );
    }

    return (
      <View style={styles.changeBadgeNeutral}>
        <Ionicons name="flag-outline" size={12} color="#475569" />
        <Text style={styles.changeBadgeNeutralText}>Initial entry</Text>
      </View>
    );
  };

  const sortOptions: { key: WeightSortOption; label: string }[] = [
    { key: 'newest', label: 'Newest' },
    { key: 'oldest', label: 'Oldest' },
    { key: 'weight-desc', label: 'Weight ↓' },
    { key: 'weight-asc', label: 'Weight ↑' },
  ];

  const filterOptions: { key: WeightHistoryFilter; label: string }[] = [
    { key: 'week', label: 'This Week' },
    { key: 'month', label: 'This Month' },
    { key: 'year', label: 'This Year' },
  ];

  return (
    <View style={styles.container}>
      <Toast
        visible={!!toast}
        message={toast?.message || ''}
        type={toast?.type || 'success'}
        onDismiss={() => setToast(null)}
      />

      {/* Sticky Header */}
      <View style={styles.stickyHeader}>
        <View style={styles.headerInner}>
          <Text style={styles.headerTitle}>Weight Tracker</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={['#007aff']}
            tintColor="#007aff"
          />
        }
      >
        {/* Add Weight Today Section */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleGroup}>
              <Ionicons name="add-circle-outline" size={23} color="#60a5fa" />
              <Text style={styles.sectionTitle}>Add Weight Today</Text>
            </View>
          </View>

          <View style={styles.inputActionRow}>
            <View
              style={[
                styles.inputBox,
                isInputFocused && !hasUpdatedToday && styles.inputBoxFocused,
                hasUpdatedToday && styles.inputBoxDisabled,
              ]}
            >
              <TextInput
                style={[
                  styles.textInput,
                  hasUpdatedToday && styles.textInputDisabled,
                ]}
                placeholder={
                  hasUpdatedToday
                    ? `Recorded today: ${todayRecord?.weight} Kg`
                    : 'Enter weight (e.g. 72.5)'
                }
                placeholderTextColor="#94a3b8"
                keyboardType="decimal-pad"
                value={weightInput}
                onChangeText={handleWeightChange}
                onFocus={() => setIsInputFocused(true)}
                onBlur={() => setIsInputFocused(false)}
                editable={!hasUpdatedToday && !submitting}
                returnKeyType="done"
                onSubmitEditing={handleUpdateWeight}
              />
              <View style={styles.unitDivider} />
              <Text style={styles.unitLabel}>Kg</Text>
            </View>

            <TouchableOpacity
              style={[
                styles.updateIconButton,
                isUpdateDisabled && styles.updateIconButtonDisabled,
              ]}
              onPress={handleUpdateWeight}
              disabled={isUpdateDisabled}
              activeOpacity={0.8}
              accessibilityLabel="Update weight"
              accessibilityState={{ disabled: isUpdateDisabled }}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Ionicons
                  name={hasUpdatedToday ? 'checkmark' : 'sync'}
                  size={22}
                  color={isUpdateDisabled ? '#64748b' : '#ffffff'}
                />
              )}
            </TouchableOpacity>
          </View>

          {hasUpdatedToday && (
            <View style={styles.recordedBanner}>
              <Ionicons name="checkmark-circle" size={18} color="#047857" />
              <Text style={styles.recordedBannerText}>
                Today&apos;s weight ({todayRecord?.weight} kg) is recorded. You can update again tomorrow.
              </Text>
            </View>
          )}
        </View>

        {/* Divider */}
        <View style={styles.sectionDivider} />

        {/* Weight History Section */}
        <View style={styles.sectionBlock}>
          <View style={styles.historyTopRow}>
            <View style={styles.sectionTitleGroup}>
              <MaterialIcons name="history" size={23} color="#60a5fa" />
              <Text style={styles.sectionTitle}>Weight History</Text>
            </View>
          </View>

          {/* Time Filter Pills: This Week / This Month / This Year */}
          <View style={styles.filterPillsRow}>
            {filterOptions.map((option) => {
              const isActive = selectedFilter === option.key;
              return (
                <TouchableOpacity
                  key={option.key}
                  style={[styles.filterPill, isActive && styles.filterPillActive]}
                  onPress={() => setSelectedFilter(option.key)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      isActive && styles.filterPillTextActive,
                    ]}
                  >
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* View Mode Bar: List View / Graph View */}
          <View style={styles.viewModeBar}>
            <Text style={styles.recordsCountText}>
              {filteredHistory.length}{' '}
              {filteredHistory.length === 1 ? 'record' : 'records'}
            </Text>

            <View style={styles.viewToggleContainer}>
              <TouchableOpacity
                style={[
                  styles.viewToggleBtn,
                  viewMode === 'list' && styles.viewToggleBtnActive,
                ]}
                onPress={() => setViewMode('list')}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: viewMode === 'list' }}
              >
                <Ionicons
                  name="list-outline"
                  size={15}
                  color={viewMode === 'list' ? '#007aff' : '#64748b'}
                />
                <Text
                  style={[
                    styles.viewToggleText,
                    viewMode === 'list' && styles.viewToggleTextActive,
                  ]}
                >
                  List View
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.viewToggleBtn,
                  viewMode === 'graph' && styles.viewToggleBtnActive,
                ]}
                onPress={() => setViewMode('graph')}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: viewMode === 'graph' }}
              >
                <Ionicons
                  name="analytics-outline"
                  size={15}
                  color={viewMode === 'graph' ? '#007aff' : '#64748b'}
                />
                <Text
                  style={[
                    styles.viewToggleText,
                    viewMode === 'graph' && styles.viewToggleTextActive,
                  ]}
                >
                  Graph View
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {filteredHistory.length > 0 && viewMode === 'list' && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.sortBar}
            >
              <View style={styles.sortLabelRow}>
                <Ionicons name="swap-vertical-outline" size={14} color="#64748b" />
                <Text style={styles.sortLabelText}>Sort:</Text>
              </View>
              <View style={styles.sortPillsRow}>
                {sortOptions.map((option) => {
                  const isActive = sortBy === option.key;
                  return (
                    <TouchableOpacity
                      key={option.key}
                      style={[styles.sortPill, isActive && styles.sortPillActive]}
                      onPress={() => setSortBy(option.key)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                    >
                      <Text
                        style={[
                          styles.sortPillText,
                          isActive && styles.sortPillTextActive,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          )}

          {loading ? (
            <View style={styles.centerStateBox}>
              <ActivityIndicator size="large" color="#007aff" />
              <Text style={[styles.stateSubtitle, { marginTop: 12 }]}>
                Loading your weight history...
              </Text>
            </View>
          ) : loadError ? (
            <View style={styles.centerStateBox}>
              <Ionicons name="alert-circle-outline" size={44} color="#ef4444" />
              <Text style={styles.stateTitle}>Unable to load records</Text>
              <Text style={styles.stateSubtitle}>{loadError}</Text>
              <TouchableOpacity
                style={styles.retryButton}
                onPress={handleRefresh}
                activeOpacity={0.85}
              >
                <Text style={styles.retryButtonText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : filteredHistory.length === 0 ? (
            <View style={styles.centerStateBox}>
              <ScaleIllustration />
              <Text style={styles.stateTitle}>No records found</Text>
              <Text style={styles.stateSubtitle}>
                Start adding your weight to see history.
              </Text>
            </View>
          ) : viewMode === 'list' ? (
            <View style={styles.listContainer}>
              {sortedHistory.map((item) => (
                <View key={item._id} style={styles.listCard}>
                  <View style={styles.listLeft}>
                    <Text style={styles.listDateText}>
                      {formatDisplayDateWithDay(item.date)}
                    </Text>
                    <Text style={styles.listWeightText}>
                      {item.weight} <Text style={styles.listWeightUnit}>kg</Text>
                    </Text>
                  </View>
                  {renderChangeIndicator(item)}
                </View>
              ))}
            </View>
          ) : (
            <WeightChart records={chartHistory} />
          )}
        </View>
      </ScrollView>
    </View>
  );
};
