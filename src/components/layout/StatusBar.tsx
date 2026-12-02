import React from 'react';
import { Flex, HStack, Text } from '@yamada-ui/react';
import { AlertTriangle, CheckCircle2, Flame, Layers, Link2 } from 'lucide-react';
import type { ComputedTaskRow, CriticalPathResult } from '../../domain/types';
import { todayISODate, toDayIndex } from '../../domain/dateUtils';

interface StatusBarProps {
  allRows: ComputedTaskRow[];
  visibleRows: ComputedTaskRow[];
  dependencyCount: number;
  violatedCount: number;
  criticalResult: CriticalPathResult;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  allRows,
  visibleRows,
  dependencyCount,
  violatedCount,
  criticalResult,
}) => {
  const leafRows = allRows.filter((r) => !r.hasChildren);
  const completedCount = leafRows.filter((r) => r.progress >= 100).length;
  const todayIdx = toDayIndex(todayISODate());
  const overdueCount = leafRows.filter(
    (r) => r.progress < 100 && toDayIndex(r.endDate) < todayIdx
  ).length;
  const avgProgress =
    leafRows.length > 0
      ? Math.round(leafRows.reduce((acc, r) => acc + r.progress, 0) / leafRows.length)
      : 0;

  return (
    <Flex
      as="footer"
      h="7"
      flexShrink={0}
      align="center"
      justify="space-between"
      px="3"
      borderTopWidth="1px"
      borderColor="border"
      bg="bg.subtle"
      fontSize="11px"
      color="fg.muted"
      userSelect="none"
    >
      <HStack gap="4">
        <HStack gap="1">
          <Layers size={12} />
          <Text>
            表示 {visibleRows.length} / 全 {allRows.length} タスク
          </Text>
        </HStack>

        <HStack gap="1">
          <CheckCircle2 size={12} color="#10b981" />
          <Text>
            完了 {completedCount}/{leafRows.length} ({avgProgress}%)
          </Text>
        </HStack>

        {overdueCount > 0 && (
          <HStack gap="1" color="fg.error" fontWeight="medium">
            <AlertTriangle size={12} />
            <Text>期限超過 {overdueCount}件</Text>
          </HStack>
        )}

        <HStack gap="1" display={{ base: 'none', sm: 'flex' }}>
          <Link2 size={12} />
          <Text>
            依存関係 {dependencyCount}
            {violatedCount > 0 && (
              <Text as="span" color="fg.warning" fontWeight="medium" ml="1">
                (制約違反 {violatedCount})
              </Text>
            )}
          </Text>
        </HStack>
      </HStack>

      <HStack gap="4">
        <HStack gap="1" display={{ base: 'none', md: 'flex' }}>
          <Flame size={12} color="#f43f5e" />
          <Text>
            クリティカルパス: {criticalResult.criticalTaskIds.size}タスク・
            {criticalResult.projectDurationDays}日
          </Text>
        </HStack>
        <Text display={{ base: 'none', lg: 'inline' }} color="fg.subtle">
          Enter編集 / Ctrl+Enter追加 / Alt+←→階層 / Ctrl+ホイールズーム
        </Text>
      </HStack>
    </Flex>
  );
};
