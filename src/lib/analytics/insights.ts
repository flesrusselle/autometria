export interface InsightItem {
  id: string;
  category: 'distance' | 'fuel' | 'energy' | 'cost' | 'efficiency';
  title: string;
  statement: string;
  traceSource: string;
  tone: 'neutral' | 'positive' | 'warning';
}

export function generateInsights(input: {
  monthlyDistanceKm: number;
  previousMonthFuelCostPhp: number;
  currentMonthFuelCostPhp: number;
  avgElectricityCostPerKmPhp: number | null;
  avgTripDistanceKm: number | null;
  latestRefuelSupportedKm: number | null;
  latestRefuelRemainingRangeKm: number | null;
  evSharePercent: number;
  monthlyOwnershipCostPhp: number;
  topExpenseCategory: { category: string; amountPhp: number } | null;
  avgDailyDistanceKm: number | null;
  currency?: string;
}): InsightItem[] {
  const sym = input.currency === 'PHP' || !input.currency ? '₱' : `${input.currency} `;
  const insights: InsightItem[] = [];

  if (input.monthlyDistanceKm > 0) {
    insights.push({
      id: 'monthly-distance',
      category: 'distance',
      title: 'Monthly Distance',
      statement: `You drove ${input.monthlyDistanceKm.toFixed(1)} km this month.`,
      traceSource: 'Derived from recorded trips in current calendar month',
      tone: 'neutral',
    });
  }

  if (input.previousMonthFuelCostPhp > 0 && input.currentMonthFuelCostPhp > 0) {
    const pct =
      ((input.currentMonthFuelCostPhp - input.previousMonthFuelCostPhp) /
        input.previousMonthFuelCostPhp) *
      100;
    const dir = pct >= 0 ? 'increased' : 'decreased';
    insights.push({
      id: 'fuel-trend',
      category: 'fuel',
      title: 'Gasoline Spend Trend',
      statement: `Your gasoline expenses ${dir} by ${Math.abs(pct).toFixed(1)}% compared to last month.`,
      traceSource: 'fuel_transactions month-over-month sum',
      tone: pct > 10 ? 'warning' : 'positive',
    });
  }

  if (input.avgElectricityCostPerKmPhp !== null) {
    insights.push({
      id: 'ev-cost-per-km',
      category: 'energy',
      title: 'Electric Cost Efficiency',
      statement: `Your average electricity cost was ${sym}${input.avgElectricityCostPerKmPhp.toFixed(2)}/km.`,
      traceSource: 'charging_sessions cost ÷ EV distance',
      tone: 'positive',
    });
  }

  if (input.avgTripDistanceKm !== null && input.avgTripDistanceKm > 0) {
    insights.push({
      id: 'avg-trip',
      category: 'distance',
      title: 'Average Trip Length',
      statement: `Your average trip distance was ${input.avgTripDistanceKm.toFixed(1)} km.`,
      traceSource: 'trips mean distance',
      tone: 'neutral',
    });
  }

  if (input.latestRefuelSupportedKm !== null) {
    insights.push({
      id: 'refuel-supported',
      category: 'fuel',
      title: 'Latest Refueling Attribution',
      statement: `Your latest refueling has supported ${input.latestRefuelSupportedKm.toFixed(1)} km of driving${
        input.latestRefuelRemainingRangeKm !== null
          ? ` with an estimated ${input.latestRefuelRemainingRangeKm.toFixed(0)} km remaining.`
          : '.'
      }`,
      traceSource: 'fuel_accounting_periods active period',
      tone: 'neutral',
    });
  }

  if (input.evSharePercent > 0) {
    insights.push({
      id: 'ev-share',
      category: 'efficiency',
      title: 'EV Mode Share',
      statement: `You drove ${input.evSharePercent.toFixed(1)}% of your recorded distance in EV mode.`,
      traceSource: 'trips ev_distance_km ÷ total distance',
      tone: input.evSharePercent >= 50 ? 'positive' : 'neutral',
    });
  }

  if (input.monthlyOwnershipCostPhp > 0) {
    insights.push({
      id: 'monthly-cost',
      category: 'cost',
      title: 'Monthly Ownership Cost',
      statement: `Your monthly ownership cost is ${sym}${input.monthlyOwnershipCostPhp.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
      traceSource: 'expenses current month sum',
      tone: 'neutral',
    });
  }

  if (input.topExpenseCategory) {
    insights.push({
      id: 'top-category',
      category: 'cost',
      title: 'Top Operating Category',
      statement: `Your most expensive operating category was ${input.topExpenseCategory.category.replace(/_/g, ' ')} (${sym}${input.topExpenseCategory.amountPhp.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`,
      traceSource: 'expenses grouped by category',
      tone: 'neutral',
    });
  }

  if (input.avgDailyDistanceKm !== null && input.avgDailyDistanceKm > 0) {
    insights.push({
      id: 'daily-avg',
      category: 'distance',
      title: 'Daily Driving Pace',
      statement: `Your average daily driving distance is ${input.avgDailyDistanceKm.toFixed(1)} km.`,
      traceSource: 'total distance ÷ active days span',
      tone: 'neutral',
    });
  }

  return insights;
}
