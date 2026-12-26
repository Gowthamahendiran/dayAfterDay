import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, LayoutChangeEvent } from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Path,
  Circle,
  Line,
  Text as SvgText,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { WeightHistoryItem } from '../types/weight';

interface WeightChartProps {
  /** Weight records sorted chronologically ascending (oldest -> newest) */
  records: WeightHistoryItem[];
}

const CHART_HEIGHT = 176;
const PAD_TOP = 14;
const PAD_BOTTOM = 28;
const PAD_LEFT = 42;
const PAD_RIGHT = 14;

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  const [, month, day] = parts;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[(month - 1) % 12]} ${day}`;
}

export const WeightChart: React.FC<WeightChartProps> = ({ records }) => {
  const [chartWidth, setChartWidth] = useState<number>(300);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  // Reset selected point when dataset changes
  useEffect(() => {
    setSelectedIndex(null);
  }, [records]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const measuredWidth = event.nativeEvent.layout.width;
    if (measuredWidth > 0 && Math.abs(measuredWidth - chartWidth) > 1) {
      setChartWidth(measuredWidth);
    }
  };

  const chartData = useMemo(() => {
    if (records.length === 0) return null;

    const weights = records.map((r) => r.weight);
    const rawMin = Math.min(...weights);
    const rawMax = Math.max(...weights);

    // Pad range so identical weights or narrow ranges still render cleanly
    const spread = rawMax - rawMin;
    const padding = spread === 0 ? 1 : Math.max(spread * 0.18, 0.4);
    const minVal = Math.floor((rawMin - padding) * 10) / 10;
    const maxVal = Math.ceil((rawMax + padding) * 10) / 10;
    const midVal = Number(((minVal + maxVal) / 2).toFixed(1));

    const plotW = Math.max(chartWidth - PAD_LEFT - PAD_RIGHT, 60);
    const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

    const points = records.map((rec, idx) => {
      const x =
        records.length === 1
          ? PAD_LEFT + plotW / 2
          : PAD_LEFT + (idx / (records.length - 1)) * plotW;
      const ratio = maxVal === minVal ? 0.5 : (rec.weight - minVal) / (maxVal - minVal);
      const y = PAD_TOP + plotH - ratio * plotH;
      return { x, y, record: rec };
    });

    const linePath = points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');

    const baselineY = PAD_TOP + plotH;
    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';

    const firstWeight = records[0].weight;
    const latestWeight = records[records.length - 1].weight;
    const netChange = Number((latestWeight - firstWeight).toFixed(2));

    // Select up to 3 X-axis labels (first, middle, last)
    const xLabels: { x: number; label: string; anchor: 'start' | 'middle' | 'end' }[] = [];
    if (points.length === 1) {
      xLabels.push({
        x: points[0].x,
        label: formatShortDate(points[0].record.date),
        anchor: 'middle',
      });
    } else if (points.length === 2) {
      xLabels.push(
        { x: points[0].x, label: formatShortDate(points[0].record.date), anchor: 'start' },
        { x: points[1].x, label: formatShortDate(points[1].record.date), anchor: 'end' }
      );
    } else {
      const midIdx = Math.floor((points.length - 1) / 2);
      xLabels.push(
        { x: points[0].x, label: formatShortDate(points[0].record.date), anchor: 'start' },
        { x: points[midIdx].x, label: formatShortDate(points[midIdx].record.date), anchor: 'middle' },
        {
          x: points[points.length - 1].x,
          label: formatShortDate(points[points.length - 1].record.date),
          anchor: 'end',
        }
      );
    }

    return {
      minVal,
      midVal,
      maxVal,
      plotW,
      plotH,
      baselineY,
      points,
      linePath,
      areaPath,
      latestWeight,
      netChange,
      xLabels,
    };
  }, [records, chartWidth]);

  if (!chartData) return null;

  const activePoint =
    selectedIndex !== null && chartData.points[selectedIndex]
      ? chartData.points[selectedIndex]
      : chartData.points[chartData.points.length - 1];

  const yTicks = [
    { value: chartData.maxVal, y: PAD_TOP },
    { value: chartData.midVal, y: PAD_TOP + chartData.plotH / 2 },
    { value: chartData.minVal, y: chartData.baselineY },
  ];

  const isPositive = chartData.netChange > 0;
  const isNegative = chartData.netChange < 0;

  return (
    <View style={styles.card}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Weight Progress</Text>
          <Text style={styles.subtitle}>
            {selectedIndex !== null
              ? `${formatShortDate(activePoint.record.date)} • ${activePoint.record.weight} kg`
              : `Latest: ${chartData.latestWeight} kg`}
          </Text>
        </View>

        {records.length > 1 && (
          <View
            style={[
              styles.deltaBadge,
              isPositive || isNegative ? styles.deltaBadgeActive : styles.deltaBadgeNeutral,
            ]}
          >
            {isPositive && <Ionicons name="arrow-up" size={12} color="#15803d" />}
            {isNegative && <Ionicons name="arrow-down" size={12} color="#15803d" />}
            {!isPositive && !isNegative && <Ionicons name="remove" size={12} color="#475569" />}
            <Text
              style={[
                styles.deltaText,
                isPositive || isNegative ? styles.deltaTextActive : styles.deltaTextNeutral,
              ]}
            >
              {isPositive ? `+${chartData.netChange}` : chartData.netChange} kg
            </Text>
          </View>
        )}
      </View>

      {/* SVG Line Chart */}
      <View style={styles.chartContainer} onLayout={handleLayout}>
        <Svg width={chartWidth} height={CHART_HEIGHT}>
          <Defs>
            <LinearGradient id="weightAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#007aff" stopOpacity="0.20" />
              <Stop offset="100%" stopColor="#007aff" stopOpacity="0.01" />
            </LinearGradient>
          </Defs>

          {/* Horizontal Gridlines & Y-Axis Labels */}
          {yTicks.map((tick, idx) => (
            <React.Fragment key={idx}>
              <Line
                x1={PAD_LEFT}
                y1={tick.y}
                x2={chartWidth - PAD_RIGHT}
                y2={tick.y}
                stroke="#e2e8f0"
                strokeWidth={1}
                strokeDasharray="4,4"
              />
              <SvgText
                x={PAD_LEFT - 8}
                y={tick.y + 4}
                textAnchor="end"
                fill="#64748b"
                fontSize={10.5}
                fontWeight="600"
              >
                {tick.value.toFixed(1)}
              </SvgText>
            </React.Fragment>
          ))}

          {/* Area Fill */}
          {chartData.areaPath ? (
            <Path d={chartData.areaPath} fill="url(#weightAreaGrad)" />
          ) : null}

          {/* Line Path */}
          {chartData.points.length > 1 ? (
            <Path
              d={chartData.linePath}
              fill="none"
              stroke="#007aff"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {/* Data Points */}
          {chartData.points.map((pt, idx) => {
            const isSelected =
              selectedIndex !== null
                ? selectedIndex === idx
                : idx === chartData.points.length - 1;
            return (
              <React.Fragment key={pt.record._id}>
                {isSelected && (
                  <Circle
                    cx={pt.x}
                    cy={pt.y}
                    r={8}
                    fill="#007aff"
                    fillOpacity={0.18}
                  />
                )}
                <Circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 4.5 : 3.2}
                  fill={isSelected ? '#007aff' : '#ffffff'}
                  stroke="#007aff"
                  strokeWidth={2}
                />
                {/* Larger invisible tap target */}
                <Circle
                  cx={pt.x}
                  cy={pt.y}
                  r={16}
                  fill="transparent"
                  onPress={() =>
                    setSelectedIndex((prev) => (prev === idx ? null : idx))
                  }
                />
              </React.Fragment>
            );
          })}

          {/* X-Axis Date Labels */}
          {chartData.xLabels.map((lbl, idx) => (
            <SvgText
              key={idx}
              x={lbl.x}
              y={CHART_HEIGHT - 6}
              textAnchor={lbl.anchor}
              fill="#64748b"
              fontSize={10.5}
              fontWeight="600"
            >
              {lbl.label}
            </SvgText>
          ))}
        </Svg>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 16,
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748b',
    marginTop: 2,
  },
  deltaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  deltaBadgeActive: {
    backgroundColor: '#dcfce7',
  },
  deltaBadgeNeutral: {
    backgroundColor: '#f1f5f9',
  },
  deltaText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  deltaTextActive: {
    color: '#15803d',
  },
  deltaTextNeutral: {
    color: '#475569',
  },
  chartContainer: {
    width: '100%',
    overflow: 'hidden',
  },
});
