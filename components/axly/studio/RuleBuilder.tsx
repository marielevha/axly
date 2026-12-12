"use client";
import { translate } from "@/lib/translations";


import { Plus, Trash2, FolderPlus } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  METRICS,
  METRIC_MAP,
  OPERATORS,
  OPERATOR_LABELS,
  PARAM_LABELS,
  PARAM_DEFAULTS,
  MAX_DEPTH,
  MAX_CONDITIONS,
  listConditions,
  newNodeId,
  type RuleGroup,
  type RuleNode,
  type RuleCondition,
  type ConditionParams,
  type MetricKey,
  type Operator,
} from "@/lib/badge-rules";
import { inputCls, selectCls } from "@/components/axly/studio/shared";

export interface Option {
  id: string;
  label: string;
}

function newCondition(): RuleCondition {
  return { type: "condition", id: newNodeId(), metric: "prompts_published", operator: "gte", value: 1, params: {} };
}

function updateNode(node: RuleNode, id: string, fn: (n: RuleNode) => RuleNode | null): RuleNode | null {
  if (node.id === id) return fn(node);
  if (node.type === "group") {
    const children = node.children.map((c) => updateNode(c, id, fn)).filter((c): c is RuleNode => c !== null);
    return { ...node, children };
  }
  return node;
}

export function RuleBuilder({
  tree,
  onChange,
  categories,
  challenges,
}: {
  tree: RuleGroup;
  onChange: (t: RuleGroup) => void;
  categories: Option[];
  challenges: Option[];
}) {
  const total = listConditions(tree).length;
  const apply = (id: string, fn: (n: RuleNode) => RuleNode | null) => {
    const next = updateNode(tree, id, fn);
    if (next && next.type === "group") onChange(next);
  };
  return (
    <GroupEditor
      group={tree}
      depth={1}
      isRoot
      canAdd={total < MAX_CONDITIONS}
      apply={apply}
      categories={categories}
      challenges={challenges}
    />
  );
}

function GroupEditor({
  group,
  depth,
  isRoot,
  canAdd,
  apply,
  categories,
  challenges,
}: {
  group: RuleGroup;
  depth: number;
  isRoot?: boolean;
  canAdd: boolean;
  apply: (id: string, fn: (n: RuleNode) => RuleNode | null) => void;
  categories: Option[];
  challenges: Option[];
}) {
  const { t, lang } = useI18n();
  const joinWord = group.op === "AND" ? t("studio.RuleBuilder.and") : t("studio.RuleBuilder.or");
  return (
    <div className={cn("space-y-2 rounded-xl border p-3", isRoot ? "border-line bg-page" : "border-dashed border-brand/40 bg-panel")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-semibold text-ink">
          {isRoot ? t("studio.RuleBuilder.the.member.earns.the.badge.if") : t("studio.RuleBuilder.group")}
        </span>
        <div className="inline-flex rounded-full border border-line bg-panel p-0.5" role="radiogroup">
          {(["AND", "OR"] as const).map((op) => (
            <button
              key={op}
              type="button"
              role="radio"
              aria-checked={group.op === op}
              onClick={() => apply(group.id, (n) => ({ ...(n as RuleGroup), op }))}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors",
                group.op === op ? "bg-brand text-white" : "text-subtle hover:text-ink",
              )}
            >
              {op === "AND" ? t("studio.RuleBuilder.all.conditions.and") : t("studio.RuleBuilder.at.least.one.or")}
            </button>
          ))}
        </div>
        {!isRoot && (
          <button
            type="button"
            onClick={() => apply(group.id, () => null)}
            className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] text-subtle hover:bg-[#DC2626]/10 hover:text-[#DC2626]"
          >
            <Trash2 size={12} /> {t("studio.RuleBuilder.remove.group")}
          </button>
        )}
      </div>

      {group.children.map((child, i) => (
        <div key={child.id} className="space-y-2">
          {i > 0 && (
            <span className="ml-2 inline-block rounded-full bg-[var(--axly-elevated)] px-2 py-0.5 text-[10px] font-bold tracking-wide text-brand">
              {joinWord}
            </span>
          )}
          {child.type === "group" ? (
            <GroupEditor group={child} depth={depth + 1} canAdd={canAdd} apply={apply} categories={categories} challenges={challenges} />
          ) : (
            <ConditionEditor
              cond={child}
              onChange={(c) => apply(child.id, () => c)}
              onRemove={group.children.length > 1 || !isRoot ? () => apply(child.id, () => null) : undefined}
              categories={categories}
              challenges={challenges}
            />
          )}
        </div>
      ))}

      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          disabled={!canAdd}
          onClick={() => apply(group.id, (n) => ({ ...(n as RuleGroup), children: [...(n as RuleGroup).children, newCondition()] }))}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[12px] font-semibold text-ink hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={13} /> {t("studio.RuleBuilder.condition")}
        </button>
        {depth < MAX_DEPTH && (
          <button
            type="button"
            disabled={!canAdd}
            onClick={() =>
              apply(group.id, (n) => ({
                ...(n as RuleGroup),
                children: [
                  ...(n as RuleGroup).children,
                  { type: "group", id: newNodeId(), op: group.op === "AND" ? "OR" : "AND", children: [newCondition()] },
                ],
              }))
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[12px] font-semibold text-ink hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FolderPlus size={13} /> {t("studio.RuleBuilder.group.cf8d80")}
          </button>
        )}
        {!canAdd && (
          <span className="self-center text-[11px] text-subtle">
            {t("studio.RuleBuilder.up.to.conditions", { MAX_CONDITIONS: MAX_CONDITIONS })}
          </span>
        )}
      </div>
    </div>
  );
}

function ConditionEditor({
  cond,
  onChange,
  onRemove,
  categories,
  challenges,
}: {
  cond: RuleCondition;
  onChange: (c: RuleCondition) => void;
  onRemove?: () => void;
  categories: Option[];
  challenges: Option[];
}) {
  const { t, lang } = useI18n();
  const info = METRIC_MAP[cond.metric];
  const step = info.decimals ? 0.1 : 1;
  const setParam = (k: keyof ConditionParams, v: string) => {
    const params = { ...(cond.params ?? {}) };
    if (!v) delete params[k];
    else if (k === "categoryId" || k === "challengeId") params[k] = v;
    else params[k] = Number(v);
    onChange({ ...cond, params });
  };

  return (
    <div className="rounded-lg border border-line bg-panel p-2.5">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:items-center">
        <select
          className={selectCls}
          value={cond.metric}
          aria-label={t("studio.RuleBuilder.metric")}
          onChange={(e) => {
            const metric = e.target.value as MetricKey;
            const keep: ConditionParams = {};
            for (const k of METRIC_MAP[metric].params) if (cond.params?.[k] !== undefined) (keep as Record<string, unknown>)[k] = cond.params[k];
            onChange({ ...cond, metric, params: keep, value: METRIC_MAP[metric].decimals ? 4 : cond.value });
          }}
        >
          {METRICS.map((m) => (
            <option key={m.key} value={m.key}>
              {lang === "fr" ? m.fr : m.en}
            </option>
          ))}
        </select>
        <select
          className={selectCls}
          value={cond.operator}
          aria-label={t("studio.RuleBuilder.operator")}
          onChange={(e) => {
            const operator = e.target.value as Operator;
            onChange({ ...cond, operator, value2: operator === "between" ? (cond.value2 ?? cond.value + 5) : null, value: operator === "at_least_once" ? 1 : cond.value });
          }}
        >
          {OPERATORS.map((o) => (
            <option key={o} value={o}>
              {lang === "fr" ? OPERATOR_LABELS[o].fr : OPERATOR_LABELS[o].en}
            </option>
          ))}
        </select>
        {cond.operator === "at_least_once" ? (
          <span className="text-[12px] text-subtle">{translate(lang, "studio.StudioView.message")}</span>
        ) : (
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={info.max}
              step={step}
              value={cond.value}
              onChange={(e) => onChange({ ...cond, value: e.target.value === "" ? 0 : Number(e.target.value) })}
              className={cn(inputCls, "tabular-nums")}
              aria-label={t("EnvironmentPanel.value")}
            />
            {cond.operator === "between" && (
              <>
                <span className="text-[12px] text-subtle">{t("studio.RuleBuilder.and.a994a6")}</span>
                <input
                  type="number"
                  min={0}
                  max={info.max}
                  step={step}
                  value={cond.value2 ?? ""}
                  onChange={(e) => onChange({ ...cond, value2: e.target.value === "" ? 0 : Number(e.target.value) })}
                  className={cn(inputCls, "tabular-nums")}
                  aria-label={t("studio.RuleBuilder.maximum.value")}
                />
              </>
            )}
          </div>
        )}
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center justify-self-end rounded-md text-subtle hover:bg-[#DC2626]/10 hover:text-[#DC2626]"
            aria-label={t("studio.RuleBuilder.remove.condition")}
          >
            <Trash2 size={14} />
          </button>
        ) : (
          <span className="hidden w-9 sm:block" />
        )}
      </div>

      {info.params.length > 0 && (
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {info.params.map((k) => (
            <label key={k} className="block space-y-0.5">
              <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-subtle">
                {lang === "fr" ? PARAM_LABELS[k].fr : PARAM_LABELS[k].en}
                {info.required?.includes(k) && " *"}
              </span>
              {k === "categoryId" || k === "challengeId" ? (
                <select className={selectCls} value={(cond.params?.[k] as string) ?? ""} onChange={(e) => setParam(k, e.target.value)}>
                  <option value="">{k === "categoryId" ? t("studio.RuleBuilder.all") : t("studio.RuleBuilder.any.challenge")}</option>
                  {(k === "categoryId" ? categories : challenges).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={k === "minRating" ? 1 : 1}
                  max={k === "minRating" ? 5 : 3650}
                  step={k === "minRating" ? 0.5 : 1}
                  placeholder={PARAM_DEFAULTS[k] !== undefined ? String(PARAM_DEFAULTS[k]) : t("studio.RuleBuilder.all.time")}
                  value={(cond.params?.[k] as number | undefined) ?? ""}
                  onChange={(e) => setParam(k, e.target.value)}
                  className={cn(inputCls, "tabular-nums")}
                />
              )}
            </label>
          ))}
        </div>
      )}
      <p className="mt-1.5 text-[11px] leading-snug text-subtle">{lang === "fr" ? info.hintFr : info.hintEn}</p>
    </div>
  );
}
