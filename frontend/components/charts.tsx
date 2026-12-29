"use client";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useReducedMotion } from "motion/react";
import type { Charts } from "@/types";
import { colors } from "@/lib/chart-colors";
export { colors } from "@/lib/chart-colors";
export function Trend({ data }: { data: Charts["trends"] }) {
  const reduced = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart
        data={data}
        margin={{ top: 10, right: 12, left: -26, bottom: 0 }}
      >
        <defs>
          <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D04A02" stopOpacity={0.16} />
            <stop offset="100%" stopColor="#D04A02" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid
          strokeDasharray="3 5"
          vertical={false}
          stroke="var(--border)"
        />
        <XAxis
          dataKey="month"
          tickFormatter={(v) =>
            new Date(`${v}-02`).toLocaleDateString("en", { month: "short" })
          }
          tickLine={false}
          axisLine={false}
          tick={{ fill: "var(--muted)", fontSize: 12 }}
        />
        <YAxis
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          tick={{ fill: "var(--muted)", fontSize: 12 }}
        />
        <Tooltip
          contentStyle={{
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            color: "var(--text)",
          }}
        />
        <Area
          type="monotone"
          dataKey="transactions"
          name="Transactions"
          stroke="#98A39B"
          fill="transparent"
          strokeWidth={2}
          isAnimationActive={!reduced}
        />
        <Area
          type="monotone"
          dataKey="exceptions"
          name="Flagged transactions"
          stroke="#D04A02"
          fill="url(#trend-fill)"
          strokeWidth={2.5}
          isAnimationActive={!reduced}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
export function Distribution({ data }: { data: Charts["severity"] }) {
  const reduced = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height={195}>
      <PieChart>
        <Pie
          data={data.filter((d) => d.value > 0)}
          dataKey="value"
          nameKey="name"
          innerRadius={62}
          outerRadius={83}
          paddingAngle={3}
          stroke="none"
          isAnimationActive={!reduced}
        >
          {data
            .filter((d) => d.value > 0)
            .map((d) => (
              <Cell key={d.name} fill={colors[d.name]} />
            ))}
        </Pie>
        <Tooltip
          contentStyle={{
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            color: "var(--text)",
          }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
