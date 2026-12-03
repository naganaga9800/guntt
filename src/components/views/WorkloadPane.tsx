import React, { useMemo, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Center,
  Flex,
  HStack,
  IconButton,
  Popover,
  Text,
  VStack,
  useColorMode,
} from '@yamada-ui/react';
import { Activity, AlertTriangle, ChevronDown, ChevronUp, X } from 'lucide-react';
import type { Member, ProjectCalendar, ProjectSettings, Task } from '../../domain/types';
import {
  computeProjectWorkloads,
  type MemberDayLoad,
  type MemberWorkloadRow,
} from '../../domain/workload';
import { formatShortDate } from '../../domain/dateUtils';
import { useUiStore } from '../../store/uiStore';

interface WorkloadPaneProps {
  tasks: Task[];
  members: Member[];
  settings: ProjectSettings;
  calendar?: ProjectCalendar;
  startDayIdx: number;
  totalDays: number;
  dayWidth: number;
  leftPaneWidth: number;
  showLeftPane: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onHorizontalScroll: (scrollLeft: number) => void;
}

const ROW_H = 30;

export const WorkloadPane: React.FC<WorkloadPaneProps> = ({
  tasks,
  members,
  settings,
  calendar,
  startDayIdx,
  totalDays,
  dayWidth,
  leftPaneWidth,
  showLeftPane,
  scrollContainerRef,
  onHorizontalScroll,
}) => {
  const openInspector = useUiStore((s) => s.openInspector);
  const toggleWorkload = useUiStore((s) => s.toggleWorkload);
  const { colorMode } = useColorMode();
  const isDark = colorMode === 'dark';

  const [collapsed, setCollapsed] = useState(false);
  const [paneHeight, setPaneHeight] = useState(184);
  const leftBodyRef = useRef<HTMLDivElement>(null);

  const endDayIdx = startDayIdx + Math.max(0, totalDays - 1);
  const summary = useMemo(
    () => computeProjectWorkloads(tasks, members, settings, calendar, startDayIdx, endDayIdx),
    [tasks, members, settings, calendar, startDayIdx, endDayIdx]
  );

  const totalWidth = totalDays * dayWidth;

  const handleStartHeightResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = paneHeight;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(110, Math.min(420, startH - (ev.clientY - startY)));
      setPaneHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleRightScroll = () => {
    const rightEl = scrollContainerRef.current;
    if (!rightEl) return;
    onHorizontalScroll(rightEl.scrollLeft);
    if (leftBodyRef.current) {
      leftBodyRef.current.scrollTop = rightEl.scrollTop;
    }
  };

  const handleLeftScroll = () => {
    const leftEl = leftBodyRef.current;
    const rightEl = scrollContainerRef.current;
    if (!leftEl || !rightEl) return;
    rightEl.scrollTop = leftEl.scrollTop;
  };

  return (
    <Flex
      direction="column"
      flexShrink={0}
      borderTopWidth="2px"
      borderColor="border"
      bg="bg"
      h={collapsed ? '32px' : `${paneHeight}px`}
      userSelect="none"
    >
      {/* Top Resize Handle */}
      {!collapsed && (
        <Box
          h="4px"
          w="full"
          cursor="row-resize"
          bg="transparent"
          _hover={{ bg: 'indigo.400' }}
          transition="background-color 0.15s"
          onPointerDown={handleStartHeightResize}
          title="ドラッグしてリソース負荷ペインの高さを調整"
        />
      )}

      {/* Pane Header */}
      <Flex
        h="28px"
        flexShrink={0}
        align="center"
        justify="space-between"
        px="3"
        bg="bg.subtle"
        borderBottomWidth={collapsed ? '0' : '1px'}
        borderColor="border.subtle"
        fontSize="11px"
      >
        <HStack gap="2">
          <HStack gap="1" fontWeight="semibold" color="fg">
            <Activity size={13} color="#4f46e5" />
            <Text>リソース・負荷ヒートマップ</Text>
          </HStack>
          {summary.overloadedMemberCount > 0 ? (
            <Badge size="sm" variant="subtle" colorScheme="rose" fontFamily="mono">
              <HStack gap="1">
                <AlertTriangle size={10} />
                <Text>
                  過負荷 {summary.overloadedMemberCount}名 ({summary.totalOverloadedDays}人日)
                </Text>
              </HStack>
            </Badge>
          ) : (
            <Badge size="sm" variant="subtle" colorScheme="emerald">
              負荷適正
            </Badge>
          )}
          <HStack gap="2" display={{ base: 'none', lg: 'flex' }} color="fg.muted" fontSize="10px">
            <HStack gap="1">
              <Box w="2.5" h="2.5" rounded="xs" bg="#10b981" opacity={0.75} />
              <Text>〜80%</Text>
            </HStack>
            <HStack gap="1">
              <Box w="2.5" h="2.5" rounded="xs" bg="#f59e0b" opacity={0.85} />
              <Text>81〜100%</Text>
            </HStack>
            <HStack gap="1">
              <Box w="2.5" h="2.5" rounded="xs" bg="#e11d48" opacity={0.9} />
              <Text>100%超 / 休暇衝突</Text>
            </HStack>
          </HStack>
        </HStack>

        <HStack gap="1">
          <IconButton
            size="xs"
            variant="ghost"
            minW="5"
            h="5"
            aria-label={collapsed ? '展開' : '折りたたむ'}
            icon={collapsed ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            onClick={() => setCollapsed((c) => !c)}
          />
          <IconButton
            size="xs"
            variant="ghost"
            minW="5"
            h="5"
            aria-label="負荷ペインを閉じる"
            icon={<X size={13} />}
            onClick={toggleWorkload}
          />
        </HStack>
      </Flex>

      {/* Body: Left Member List + Right Synced Heatmap */}
      {!collapsed && (
        <Flex flex="1" minH="0" overflow="hidden">
          {showLeftPane && (
            <Box
              ref={leftBodyRef}
              onScroll={handleLeftScroll}
              w={`${leftPaneWidth}px`}
              flexShrink={0}
              borderRightWidth="1px"
              borderColor="border"
              overflowY="auto"
              overflowX="hidden"
              bg="bg"
            >
              {summary.rows.length === 0 ? (
                <Center h="full" fontSize="xs" color="fg.subtle">
                  メンバーが登録されていません
                </Center>
              ) : (
                summary.rows.map((mRow) => (
                  <Flex
                    key={mRow.member.id}
                    h={`${ROW_H}px`}
                    align="center"
                    justify="space-between"
                    px="2.5"
                    gap="1.5"
                    borderBottomWidth="1px"
                    borderColor="border.subtle"
                    fontSize="11px"
                  >
                    <HStack gap="1.5" minW="0" flex="1">
                      <Box
                        w="2.5"
                        h="2.5"
                        rounded="full"
                        flexShrink={0}
                        style={{ backgroundColor: mRow.member.color }}
                      />
                      <Text fontWeight="medium" truncated>
                        {mRow.member.name}
                      </Text>
                      {mRow.member.role && (
                        <Text fontSize="10px" color="fg.subtle" truncated display={{ base: 'none', lg: 'inline' }}>
                          {mRow.member.role}
                        </Text>
                      )}
                    </HStack>
                    <HStack gap="1.5" flexShrink={0} fontFamily="mono" fontSize="10px">
                      <Text color="fg.muted" title="日次キャパシティ">
                        {mRow.dailyCapacityHours}h/日
                      </Text>
                      <Text color="fg.emphasized" title="表示期間内の合計割当工数">
                        {mRow.totalAllocatedHours}h
                      </Text>
                      {mRow.overloadedDays > 0 && (
                        <Badge size="sm" colorScheme="rose" variant="solid" px="1" fontSize="9px">
                          +{mRow.overloadedDays}日
                        </Badge>
                      )}
                    </HStack>
                  </Flex>
                ))
              )}
            </Box>
          )}

          {/* Right Heatmap Grid */}
          <Box
            ref={scrollContainerRef}
            onScroll={handleRightScroll}
            flex="1"
            minW="0"
            overflow="auto"
            position="relative"
          >
            <Box w={`${totalWidth}px`} minH="full" position="relative">
              {summary.rows.map((mRow) => (
                <WorkloadMemberTimelineRow
                  key={mRow.member.id}
                  mRow={mRow}
                  dayWidth={dayWidth}
                  isDark={isDark}
                  onOpenTask={(taskId) => openInspector(taskId)}
                />
              ))}
            </Box>
          </Box>
        </Flex>
      )}
    </Flex>
  );
};

const WorkloadMemberTimelineRow: React.FC<{
  mRow: MemberWorkloadRow;
  dayWidth: number;
  isDark: boolean;
  onOpenTask: (taskId: string) => void;
}> = React.memo(({ mRow, dayWidth, isDark, onOpenTask }) => {
  return (
    <Box
      position="relative"
      h={`${ROW_H}px`}
      borderBottomWidth="1px"
      borderColor="border.subtle"
    >
      {mRow.days.map((cell, idx) => {
        if (cell.status === 'idle' && !cell.isLeave) return null;

        const bg = getCellBg(cell, isDark);
        const textColor =
          cell.status === 'overloaded' || cell.status === 'leave_conflict'
            ? '#ffffff'
            : cell.status === 'high'
              ? isDark
                ? '#fef3c7'
                : '#78350f'
              : cell.status === 'ok'
                ? isDark
                  ? '#d1fae5'
                  : '#065f46'
                : isDark
                  ? '#fcd34d'
                  : '#92400e';

        const pct =
          cell.capacityHours > 0
            ? Math.round(cell.utilization * 100)
            : cell.allocatedHours > 0
              ? 999
              : 0;

        const cellLabel =
          cell.status === 'leave_conflict'
            ? '休!'
            : cell.isLeave && cell.allocatedHours === 0
              ? '休'
              : dayWidth >= 28
                ? `${cell.allocatedHours}h`
                : dayWidth >= 14
                  ? `${pct > 999 ? '!' : pct}`
                  : '';

        if (cell.allocatedHours === 0 && cell.isLeave) {
          return (
            <Center
              key={cell.dayIdx}
              position="absolute"
              left={`${idx * dayWidth}px`}
              top="2px"
              w={`${Math.max(2, dayWidth - 1)}px`}
              h={`${ROW_H - 4}px`}
              rounded="xs"
              fontSize="9px"
              color={textColor}
              title={`${mRow.member.name} ${cell.date}: 個別休暇`}
              style={{
                backgroundImage:
                  'repeating-linear-gradient(-45deg, rgba(245,158,11,0.28) 0 3px, transparent 3px 6px)',
              }}
            >
              {dayWidth >= 24 ? '休' : ''}
            </Center>
          );
        }

        return (
          <Popover.Root key={cell.dayIdx}>
            <Popover.Trigger>
              <Center
                position="absolute"
                left={`${idx * dayWidth}px`}
                top="2px"
                w={`${Math.max(2, dayWidth - 1)}px`}
                h={`${ROW_H - 4}px`}
                rounded="xs"
                cursor="pointer"
                fontSize="9px"
                fontFamily="mono"
                fontWeight="semibold"
                color={textColor}
                style={{ backgroundColor: bg }}
                title={`${mRow.member.name} (${cell.date}): ${cell.allocatedHours}h / ${cell.capacityHours}h (${cell.status === 'leave_conflict' ? '休暇衝突' : `${pct}%`})`}
              >
                {cellLabel}
              </Center>
            </Popover.Trigger>
            <Popover.Content w="230px" zIndex={70}>
              <Popover.Body p="2.5">
                <VStack gap="1.5" align="stretch" fontSize="xs">
                  <Flex align="center" justify="space-between">
                    <Text fontWeight="bold">{mRow.member.name}</Text>
                    <Text fontFamily="mono" fontSize="11px" color="fg.muted">
                      {formatShortDate(cell.date)}
                    </Text>
                  </Flex>
                  <Flex align="center" justify="space-between" fontSize="11px">
                    <Text color="fg.muted">割当 / キャパ</Text>
                    <Text fontFamily="mono" fontWeight="bold">
                      {cell.allocatedHours}h / {cell.capacityHours}h{' '}
                      {cell.status === 'leave_conflict' ? '(休暇衝突)' : `(${pct}%)`}
                    </Text>
                  </Flex>
                  <VStack
                    gap="1"
                    align="stretch"
                    pt="1.5"
                    borderTopWidth="1px"
                    borderColor="border.subtle"
                  >
                    {cell.entries.map((entry) => (
                      <Flex
                        key={entry.taskId}
                        align="center"
                        justify="space-between"
                        gap="2"
                        px="1.5"
                        py="1"
                        rounded="sm"
                        cursor="pointer"
                        _hover={{ bg: 'bg.subtle' }}
                        onClick={() => onOpenTask(entry.taskId)}
                      >
                        <Text fontSize="11px" truncated flex="1">
                          {entry.taskTitle}
                        </Text>
                        <Text fontFamily="mono" fontSize="10px" color="fg.muted" flexShrink={0}>
                          {entry.hours}h
                        </Text>
                      </Flex>
                    ))}
                  </VStack>
                </VStack>
              </Popover.Body>
            </Popover.Content>
          </Popover.Root>
        );
      })}
    </Box>
  );
});

WorkloadMemberTimelineRow.displayName = 'WorkloadMemberTimelineRow';

function getCellBg(cell: MemberDayLoad, isDark: boolean): string {
  switch (cell.status) {
    case 'leave_conflict':
      return '#be123c';
    case 'overloaded':
      return '#e11d48';
    case 'high':
      return isDark ? 'rgba(245, 158, 11, 0.55)' : 'rgba(251, 191, 36, 0.72)';
    case 'ok':
      return isDark ? 'rgba(16, 185, 129, 0.45)' : 'rgba(52, 211, 153, 0.55)';
    default:
      return 'transparent';
  }
}
