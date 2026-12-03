import React, { useMemo } from 'react';
import {
  Badge,
  Box,
  Flex,
  Grid,
  HStack,
  Progress,
  Text,
  VStack,
} from '@yamada-ui/react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  TrendingDown,
  Users,
} from 'lucide-react';
import type { ComputedTaskRow, CriticalPathResult } from '../../domain/types';
import { computeProjectVarianceSummary, formatVarianceDays } from '../../domain/variance';
import { computeProjectWorkloads } from '../../domain/workload';
import { formatShortDate, todayISODate, toDayIndex } from '../../domain/dateUtils';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

interface SummaryViewProps {
  rows: ComputedTaskRow[];
  criticalResult: CriticalPathResult;
}

export const SummaryView: React.FC<SummaryViewProps> = ({ rows, criticalResult }) => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const tasks = useProjectStore((s) => s.tasks);
  const openInspector = useUiStore((s) => s.openInspector);

  const leafRows = useMemo(
    () => rows.filter((r) => !r.hasChildren && !r.isAncestorOnly),
    [rows]
  );

  const members = currentProject?.members ?? [];
  const settings = currentProject?.settings;
  const calendar = currentProject?.calendar;

  const varianceSummary = useMemo(() => computeProjectVarianceSummary(leafRows), [leafRows]);

  const metrics = useMemo(() => {
    const total = leafRows.length;
    const completed = leafRows.filter((r) => r.progress >= 100).length;
    const inProgress = leafRows.filter((r) => r.progress > 0 && r.progress < 100).length;
    const notStarted = leafRows.filter((r) => r.progress === 0).length;
    const overdue = leafRows.filter((r) => r.scheduleHealth === 'overdue').length;
    const constraintErrors = leafRows.filter((r) => r.constraintViolated).length;
    const avgProgress =
      total > 0
        ? Math.round(leafRows.reduce((acc, r) => acc + r.progress, 0) / total)
        : 0;
    const totalEstHours = leafRows.reduce((acc, r) => acc + (r.task.estimatedHours ?? 0), 0);
    return {
      total,
      completed,
      inProgress,
      notStarted,
      overdue,
      constraintErrors,
      avgProgress,
      totalEstHours,
    };
  }, [leafRows]);

  const workloadSummary = useMemo(() => {
    if (!settings || leafRows.length === 0) return null;
    let minIdx = toDayIndex(todayISODate());
    let maxIdx = minIdx + 30;
    for (const r of leafRows) {
      minIdx = Math.min(minIdx, toDayIndex(r.startDate));
      maxIdx = Math.max(maxIdx, toDayIndex(r.endDate));
    }
    return computeProjectWorkloads(tasks, members, settings, calendar, minIdx, maxIdx);
  }, [tasks, members, settings, calendar, leafRows]);

  const memberStats = useMemo(() => {
    const wlMap = new Map(
      (workloadSummary?.rows ?? []).map((w) => [w.member.id, w])
    );
    return members.map((m) => {
      const assigned = leafRows.filter((r) => r.task.assigneeIds.includes(m.id));
      const done = assigned.filter((r) => r.progress >= 100).length;
      const delayed = assigned.filter(
        (r) =>
          r.scheduleHealth === 'overdue' ||
          (r.endVarianceDays !== null && r.endVarianceDays > 0)
      ).length;
      const avgProg =
        assigned.length > 0
          ? Math.round(assigned.reduce((acc, r) => acc + r.progress, 0) / assigned.length)
          : 0;
      const wl = wlMap.get(m.id);
      return {
        member: m,
        count: assigned.length,
        done,
        delayed,
        avgProg,
        allocatedHours: wl?.totalAllocatedHours ?? 0,
        overloadedDays: wl?.overloadedDays ?? 0,
      };
    });
  }, [members, leafRows, workloadSummary]);

  const selectFieldBreakdowns = useMemo(() => {
    const defs = (currentProject?.customFieldDefs ?? []).filter(
      (d) => (d.type === 'select' || d.type === 'multi_select') && (d.options?.length ?? 0) > 0
    );
    return defs.map((def) => {
      const counts = (def.options ?? []).map((opt) => {
        const matched = leafRows.filter((r) => {
          const val = r.task.customFields?.[def.id];
          if (Array.isArray(val)) return val.includes(opt.id);
          return val === opt.id;
        });
        const done = matched.filter((r) => r.progress >= 100).length;
        return { option: opt, count: matched.length, done };
      });
      return { def, counts };
    });
  }, [currentProject?.customFieldDefs, leafRows]);

  const attentionTasks = useMemo(
    () =>
      leafRows.filter(
        (r) =>
          r.scheduleHealth === 'overdue' ||
          (r.endVarianceDays !== null && r.endVarianceDays > 0) ||
          r.constraintViolated
      ),
    [leafRows]
  );

  const criticalTasks = useMemo(
    () => leafRows.filter((r) => r.isCritical),
    [leafRows]
  );

  return (
    <Box flex="1" minH="0" overflowY="auto" bg="bg.subtle" p={{ base: '3', md: '5' }}>
      <VStack maxW="1280px" mx="auto" gap="5" align="stretch">
        {/* Top KPI Cards */}
        <Grid
          templateColumns={{ base: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)', xl: 'repeat(6, 1fr)' }}
          gap="3"
        >
          <KpiCard
            icon={<CheckCircle2 size={15} color="#059669" />}
            label="完了 / 全タスク"
            value={`${metrics.completed} / ${metrics.total}`}
            sub={`平均進捗 ${metrics.avgProgress}%`}
          />
          <KpiCard
            icon={<Clock size={15} color="#4f46e5" />}
            label="計画遵守率"
            value={
              varianceSummary.onTimeRate !== null ? `${varianceSummary.onTimeRate}%` : '—'
            }
            sub={
              varianceSummary.totalWithBaseline > 0
                ? `計画遅延 ${varianceSummary.delayedCount}件`
                : '基準線未記録'
            }
          />
          <KpiCard
            icon={<TrendingDown size={15} color="#e11d48" />}
            label="期限超過"
            value={`${metrics.overdue}件`}
            valueColor={metrics.overdue > 0 ? 'fg.error' : undefined}
            sub={
              varianceSummary.maxDelayDays > 0
                ? `最大遅延 +${varianceSummary.maxDelayDays}日`
                : '大きな遅延なし'
            }
          />
          <KpiCard
            icon={<Flame size={15} color="#e11d48" />}
            label="クリティカル期間"
            value={`${criticalResult.projectDurationDays}日`}
            sub={`CPタスク ${criticalTasks.length}件`}
          />
          <KpiCard
            icon={<Activity size={15} color="#d97706" />}
            label="リソース過負荷"
            value={`${workloadSummary?.overloadedMemberCount ?? 0}名`}
            valueColor={
              (workloadSummary?.overloadedMemberCount ?? 0) > 0 ? 'fg.error' : 'fg.success'
            }
            sub={`計 ${workloadSummary?.totalOverloadedDays ?? 0}人日`}
          />
          <KpiCard
            icon={<AlertTriangle size={15} color="#d97706" />}
            label="制約違反"
            value={`${metrics.constraintErrors}件`}
            valueColor={metrics.constraintErrors > 0 ? 'fg.error' : undefined}
            sub={metrics.totalEstHours > 0 ? `見積合計 ${metrics.totalEstHours}h` : '制約正常'}
          />
        </Grid>

        {/* Member Summary & Custom Field Breakdowns */}
        <Grid templateColumns={{ base: '1fr', lg: '2fr 1fr' }} gap="4">
          {/* Member Table */}
          <Box p="4" rounded="xl" bg="bg" borderWidth="1px" borderColor="border">
            <HStack gap="2" mb="3">
              <Users size={15} color="#4f46e5" />
              <Text fontSize="sm" fontWeight="bold">
                担当者別サマリー・負荷状況
              </Text>
            </HStack>
            {memberStats.length === 0 ? (
              <Text fontSize="xs" color="fg.subtle">
                メンバーが登録されていません
              </Text>
            ) : (
              <VStack gap="2.5" align="stretch">
                {memberStats.map((st) => (
                  <Box
                    key={st.member.id}
                    p="2.5"
                    rounded="lg"
                    bg="bg.subtle"
                    borderWidth="1px"
                    borderColor="border.subtle"
                  >
                    <Flex align="center" justify="space-between" gap="2" mb="1.5" wrap="wrap">
                      <HStack gap="2">
                        <Box
                          w="2.5"
                          h="2.5"
                          rounded="full"
                          style={{ backgroundColor: st.member.color }}
                        />
                        <Text fontSize="xs" fontWeight="bold">
                          {st.member.name}
                        </Text>
                        {st.member.role && (
                          <Badge size="sm" variant="subtle" colorScheme="gray">
                            {st.member.role}
                          </Badge>
                        )}
                      </HStack>
                      <HStack gap="2" fontSize="11px" fontFamily="mono">
                        <Text color="fg.muted">
                          {st.done}/{st.count}件完了
                        </Text>
                        <Text color="fg.muted">割当 {st.allocatedHours}h</Text>
                        {st.delayed > 0 && (
                          <Badge size="sm" variant="subtle" colorScheme="rose">
                            遅延 {st.delayed}
                          </Badge>
                        )}
                        {st.overloadedDays > 0 && (
                          <Badge size="sm" variant="solid" colorScheme="rose">
                            過負荷 {st.overloadedDays}日
                          </Badge>
                        )}
                      </HStack>
                    </Flex>
                    <HStack gap="2">
                      <Box flex="1">
                        <Progress
                          size="xs"
                          shape="circle"
                          value={st.avgProg}
                          rangeColor={st.member.color}
                        />
                      </Box>
                      <Text fontSize="11px" fontFamily="mono" w="36px" textAlign="right">
                        {st.avgProg}%
                      </Text>
                    </HStack>
                  </Box>
                ))}
              </VStack>
            )}
          </Box>

          {/* Status & Custom Field Distribution */}
          <VStack gap="4" align="stretch">
            <Box p="4" rounded="xl" bg="bg" borderWidth="1px" borderColor="border">
              <Text fontSize="sm" fontWeight="bold" mb="3">
                ステータス分布
              </Text>
              <VStack gap="2" align="stretch" fontSize="xs">
                {[
                  { label: '完了 (100%)', count: metrics.completed, color: '#059669' },
                  { label: '進行中', count: metrics.inProgress, color: '#4f46e5' },
                  { label: '未着手 (0%)', count: metrics.notStarted, color: '#94a3b8' },
                ].map((item) => {
                  const pct = metrics.total > 0 ? Math.round((item.count / metrics.total) * 100) : 0;
                  return (
                    <Box key={item.label}>
                      <Flex justify="space-between" mb="1" fontSize="11px">
                        <Text>{item.label}</Text>
                        <Text fontFamily="mono" color="fg.muted">
                          {item.count}件 ({pct}%)
                        </Text>
                      </Flex>
                      <Progress size="xs" shape="circle" value={pct} rangeColor={item.color} />
                    </Box>
                  );
                })}
              </VStack>
            </Box>

            {selectFieldBreakdowns.map(({ def, counts }) => (
              <Box key={def.id} p="4" rounded="xl" bg="bg" borderWidth="1px" borderColor="border">
                <Text fontSize="sm" fontWeight="bold" mb="3">
                  {def.name} 別集計
                </Text>
                <VStack gap="2" align="stretch">
                  {counts.map(({ option, count, done }) => {
                    const pct = metrics.total > 0 ? Math.round((count / metrics.total) * 100) : 0;
                    return (
                      <Box key={option.id}>
                        <Flex justify="space-between" mb="1" fontSize="11px">
                          <HStack gap="1.5">
                            <Box
                              w="2"
                              h="2"
                              rounded="full"
                              style={{ backgroundColor: option.color }}
                            />
                            <Text>{option.label}</Text>
                          </HStack>
                          <Text fontFamily="mono" color="fg.muted">
                            {count}件（完了 {done}）
                          </Text>
                        </Flex>
                        <Progress size="xs" shape="circle" value={pct} rangeColor={option.color} />
                      </Box>
                    );
                  })}
                </VStack>
              </Box>
            ))}
          </VStack>
        </Grid>

        {/* Attention Tasks & Critical Tasks */}
        <Grid templateColumns={{ base: '1fr', lg: 'repeat(2, 1fr)' }} gap="4">
          <Box p="4" rounded="xl" bg="bg" borderWidth="1px" borderColor="border">
            <HStack gap="2" mb="3">
              <AlertTriangle size={15} color="#e11d48" />
              <Text fontSize="sm" fontWeight="bold">
                要注意タスク（期限超過・計画遅延・制約違反）
              </Text>
              <Badge size="sm" variant="subtle" colorScheme="rose">
                {attentionTasks.length}件
              </Badge>
            </HStack>
            {attentionTasks.length === 0 ? (
              <Text fontSize="xs" color="fg.subtle">
                現在、遅延・制約違反のあるタスクはありません
              </Text>
            ) : (
              <VStack gap="1.5" align="stretch" maxH="280px" overflowY="auto">
                {attentionTasks.map((r) => (
                  <Flex
                    key={r.task.id}
                    align="center"
                    justify="space-between"
                    gap="2"
                    p="2"
                    rounded="lg"
                    bg="bg.subtle"
                    cursor="pointer"
                    _hover={{ bg: 'indigo.subtle' }}
                    onClick={() => openInspector(r.task.id)}
                  >
                    <VStack gap="0.5" align="start" minW="0" flex="1">
                      <HStack gap="1.5">
                        <Text fontSize="10px" fontFamily="mono" color="fg.subtle">
                          {r.wbsNumber}
                        </Text>
                        <Text fontSize="xs" fontWeight="semibold" truncated>
                          {r.task.title}
                        </Text>
                      </HStack>
                      {r.constraintMessage && (
                        <Text fontSize="10px" color="fg.error">
                          {r.constraintMessage}
                        </Text>
                      )}
                    </VStack>
                    <HStack gap="1.5" flexShrink={0}>
                      <Text fontSize="10px" fontFamily="mono" color="fg.muted">
                        〜{formatShortDate(r.endDate)}
                      </Text>
                      {r.endVarianceDays !== null && r.endVarianceDays > 0 && (
                        <Badge size="sm" colorScheme="rose" variant="subtle" fontFamily="mono">
                          {formatVarianceDays(r.endVarianceDays)}
                        </Badge>
                      )}
                      <Badge size="sm" variant="subtle" fontFamily="mono">
                        {r.progress}%
                      </Badge>
                    </HStack>
                  </Flex>
                ))}
              </VStack>
            )}
          </Box>

          <Box p="4" rounded="xl" bg="bg" borderWidth="1px" borderColor="border">
            <HStack gap="2" mb="3">
              <Flame size={15} color="#e11d48" />
              <Text fontSize="sm" fontWeight="bold">
                クリティカルパスタスク（余裕 0 日）
              </Text>
              <Badge size="sm" variant="subtle" colorScheme="rose">
                {criticalTasks.length}件
              </Badge>
            </HStack>
            {criticalTasks.length === 0 ? (
              <Text fontSize="xs" color="fg.subtle">
                クリティカルタスクがありません
              </Text>
            ) : (
              <VStack gap="1.5" align="stretch" maxH="280px" overflowY="auto">
                {criticalTasks.map((r) => (
                  <Flex
                    key={r.task.id}
                    align="center"
                    justify="space-between"
                    gap="2"
                    p="2"
                    rounded="lg"
                    bg="bg.subtle"
                    cursor="pointer"
                    _hover={{ bg: 'indigo.subtle' }}
                    onClick={() => openInspector(r.task.id)}
                  >
                    <HStack gap="1.5" minW="0" flex="1">
                      <Text fontSize="10px" fontFamily="mono" color="fg.subtle">
                        {r.wbsNumber}
                      </Text>
                      <Text fontSize="xs" fontWeight="semibold" truncated>
                        {r.task.title}
                      </Text>
                    </HStack>
                    <HStack gap="2" flexShrink={0} fontFamily="mono" fontSize="10px" color="fg.muted">
                      <Text>
                        {formatShortDate(r.startDate)}〜{formatShortDate(r.endDate)}
                      </Text>
                      <Badge size="sm" variant="subtle">
                        {r.progress}%
                      </Badge>
                    </HStack>
                  </Flex>
                ))}
              </VStack>
            )}
          </Box>
        </Grid>
      </VStack>
    </Box>
  );
};

const KpiCard: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  valueColor?: string;
}> = ({ icon, label, value, sub, valueColor }) => (
  <Box p="3.5" rounded="xl" bg="bg" borderWidth="1px" borderColor="border">
    <HStack gap="1.5" color="fg.muted" fontSize="11px" mb="1.5">
      {icon}
      <Text fontWeight="semibold" truncated>
        {label}
      </Text>
    </HStack>
    <Text fontSize="xl" fontWeight="bold" fontFamily="mono" color={valueColor ?? 'fg'}>
      {value}
    </Text>
    <Text fontSize="10px" color="fg.muted" mt="0.5" truncated>
      {sub}
    </Text>
  </Box>
);
