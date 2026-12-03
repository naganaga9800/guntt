import React, { useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Flex,
  Grid,
  HStack,
  IconButton,
  SegmentedControl,
  Text,
  VStack,
  useColorMode,
} from '@yamada-ui/react';
import {
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Diamond,
  Plus,
} from 'lucide-react';
import type { ComputedTaskRow } from '../../domain/types';
import {
  addDaysISO,
  fromDayIndex,
  getDayCalendarMeta,
  getDayOfWeekFromIndex,
  getTaskLeaveMembers,
  parseISOParts,
  todayISODate,
  toDayIndex,
} from '../../domain/dateUtils';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

interface CalendarViewProps {
  rows: ComputedTaskRow[];
}

const WEEKDAY_HEADERS = ['月', '火', '水', '木', '金', '土', '日'];

export const CalendarView: React.FC<CalendarViewProps> = ({ rows }) => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const addTask = useProjectStore((s) => s.addTask);
  const openInspector = useUiStore((s) => s.openInspector);
  const pushToast = useUiStore((s) => s.pushToast);

  const { colorMode } = useColorMode();
  const isDark = colorMode === 'dark';

  const today = todayISODate();
  const [scope, setScope] = useState<'month' | 'week'>('month');
  const [anchorDate, setAnchorDate] = useState<string>(today);

  const settings = currentProject?.settings;
  const calendar = currentProject?.calendar;
  const members = currentProject?.members ?? [];

  const leafRows = useMemo(
    () => rows.filter((r) => !r.hasChildren && !r.isAncestorOnly),
    [rows]
  );

  // 月間(月曜始まり6週=42日) または 週間(月曜始まり7日) の日付配列を生成
  const { days, headerLabel, currentMonth } = useMemo(() => {
    const [y, m] = parseISOParts(anchorDate);
    if (scope === 'week') {
      const aIdx = toDayIndex(anchorDate);
      const dow = getDayOfWeekFromIndex(aIdx); // 0=日..6=土
      const diffToMon = dow === 0 ? -6 : 1 - dow;
      const monIdx = aIdx + diffToMon;
      const list = Array.from({ length: 7 }, (_, i) => fromDayIndex(monIdx + i));
      const [sy, sm, sd] = parseISOParts(list[0]);
      const [, em, ed] = parseISOParts(list[6]);
      return {
        days: list,
        headerLabel: `${sy}年 ${sm}/${sd} 〜 ${em}/${ed}`,
        currentMonth: m,
      };
    }

    const firstISO = `${y}-${String(m).padStart(2, '0')}-01`;
    const firstIdx = toDayIndex(firstISO);
    const firstDow = getDayOfWeekFromIndex(firstIdx);
    const leadDays = firstDow === 0 ? 6 : firstDow - 1;
    const gridStartIdx = firstIdx - leadDays;
    const list = Array.from({ length: 42 }, (_, i) => fromDayIndex(gridStartIdx + i));
    return {
      days: list,
      headerLabel: `${y}年 ${m}月`,
      currentMonth: m,
    };
  }, [anchorDate, scope]);

  const stepPeriod = (dir: -1 | 1) => {
    if (scope === 'week') {
      setAnchorDate(addDaysISO(anchorDate, dir * 7));
      return;
    }
    const [y, m] = parseISOParts(anchorDate);
    let nextY = y;
    let nextM = m + dir;
    if (nextM < 1) {
      nextY -= 1;
      nextM = 12;
    } else if (nextM > 12) {
      nextY += 1;
      nextM = 1;
    }
    setAnchorDate(`${nextY}-${String(nextM).padStart(2, '0')}-01`);
  };

  const handleQuickAddOnDate = (iso: string) => {
    const created = addTask({ startDate: iso, endDate: iso, title: '新しいタスク' });
    if (created) {
      openInspector(created.id);
      pushToast(`${iso} にタスクを追加しました`, 'success', true);
    }
  };

  const allMemberIds = useMemo(() => members.map((m) => m.id), [members]);

  return (
    <Flex direction="column" flex="1" minH="0" overflow="hidden" bg="bg">
      {/* Calendar Top Controls */}
      <Flex
        align="center"
        justify="space-between"
        px="4"
        py="2"
        borderBottomWidth="1px"
        borderColor="border"
        bg="bg.subtle"
        gap="2"
        flexWrap="wrap"
      >
        <HStack gap="2">
          <HStack gap="1">
            <IconButton
              size="xs"
              variant="outline"
              bg="bg"
              aria-label="前の期間"
              icon={<ChevronLeft size={14} />}
              onClick={() => stepPeriod(-1)}
            />
            <Button
              size="xs"
              variant="outline"
              bg="bg"
              onClick={() => setAnchorDate(today)}
            >
              今日
            </Button>
            <IconButton
              size="xs"
              variant="outline"
              bg="bg"
              aria-label="次の期間"
              icon={<ChevronRight size={14} />}
              onClick={() => stepPeriod(1)}
            />
          </HStack>
          <Text fontSize="sm" fontWeight="bold">
            {headerLabel}
          </Text>
        </HStack>

        <SegmentedControl.Root
          size="sm"
          value={scope}
          onChange={(v) => setScope(v as 'month' | 'week')}
        >
          <SegmentedControl.Item value="month">月間</SegmentedControl.Item>
          <SegmentedControl.Item value="week">週間</SegmentedControl.Item>
        </SegmentedControl.Root>
      </Flex>

      {/* Weekday Header */}
      <Grid
        templateColumns="repeat(7, 1fr)"
        borderBottomWidth="1px"
        borderColor="border"
        bg="bg.subtle"
        flexShrink={0}
      >
        {WEEKDAY_HEADERS.map((label, idx) => (
          <Box
            key={label}
            py="1.5"
            textAlign="center"
            fontSize="11px"
            fontWeight="semibold"
            color={idx === 5 ? 'blue.500' : idx === 6 ? 'fg.error' : 'fg.muted'}
            borderRightWidth={idx < 6 ? '1px' : '0'}
            borderColor="border.subtle"
          >
            {label}
          </Box>
        ))}
      </Grid>

      {/* Calendar Grid */}
      <Grid
        flex="1"
        minH="0"
        overflowY="auto"
        templateColumns="repeat(7, minmax(0, 1fr))"
        templateRows={scope === 'week' ? '1fr' : 'repeat(6, minmax(112px, 1fr))'}
      >
        {days.map((iso) => {
          const [, m, d] = parseISOParts(iso);
          const isOtherMonth = scope === 'month' && m !== currentMonth;
          const isToday = iso === today;
          const meta = settings
            ? getDayCalendarMeta(iso, settings, calendar)
            : { kind: 'workday' as const, isNonWorking: false };

          const dayTasks = leafRows.filter(
            (r) => iso >= r.startDate && iso <= r.endDate
          );
          const dayLeaves = getTaskLeaveMembers(iso, allMemberIds, members);

          const cellBg =
            meta.kind === 'special_holiday'
              ? isDark
                ? 'rgba(180, 83, 9, 0.16)'
                : 'rgba(254, 243, 199, 0.5)'
              : meta.kind === 'holiday'
                ? isDark
                  ? 'rgba(136, 19, 55, 0.14)'
                  : 'rgba(255, 228, 230, 0.45)'
                : meta.kind === 'weekend'
                  ? isDark
                    ? 'rgba(255,255,255,0.02)'
                    : 'rgba(15,23,42,0.025)'
                  : undefined;

          const maxShow = scope === 'week' ? 14 : 4;

          return (
            <Flex
              key={iso}
              direction="column"
              p="1.5"
              gap="1"
              borderRightWidth="1px"
              borderBottomWidth="1px"
              borderColor="border.subtle"
              opacity={isOtherMonth ? 0.5 : 1}
              style={{ backgroundColor: cellBg }}
              overflow="hidden"
              css={{ '&:hover .cal-add-btn': { opacity: 1 } }}
            >
              {/* Date Row */}
              <Flex align="center" justify="space-between" gap="1">
                <HStack gap="1" minW="0">
                  <Text
                    fontSize="11px"
                    fontFamily="mono"
                    fontWeight={isToday ? 'bold' : 'medium'}
                    px={isToday ? '1.5' : '0.5'}
                    rounded="full"
                    bg={isToday ? 'indigo.600' : undefined}
                    color={
                      isToday
                        ? 'white'
                        : meta.kind === 'holiday'
                          ? 'fg.error'
                          : meta.kind === 'special_holiday'
                            ? 'amber.600'
                            : 'fg'
                    }
                  >
                    {d}
                  </Text>
                  {meta.label && (
                    <Text
                      fontSize="9px"
                      truncated
                      color={
                        meta.kind === 'special_workday'
                          ? 'fg.success'
                          : meta.kind === 'special_holiday'
                            ? 'amber.600'
                            : 'fg.error'
                      }
                      title={meta.label}
                    >
                      {meta.label}
                    </Text>
                  )}
                </HStack>

                <IconButton
                  className="cal-add-btn"
                  opacity={0}
                  transition="opacity 0.15s"
                  size="xs"
                  variant="ghost"
                  minW="4"
                  w="4"
                  h="4"
                  p="0"
                  aria-label="この日にタスク追加"
                  title={`${iso} にタスクを追加`}
                  icon={<Plus size={11} />}
                  onClick={() => handleQuickAddOnDate(iso)}
                />
              </Flex>

              {/* Member Leaves */}
              {dayLeaves.length > 0 && (
                <Flex wrap="wrap" gap="0.5">
                  {dayLeaves.slice(0, 2).map((lv) => (
                    <Badge
                      key={lv.member.id}
                      size="sm"
                      variant="subtle"
                      colorScheme="amber"
                      fontSize="9px"
                      px="1"
                    >
                      <HStack gap="0.5">
                        <CalendarOff size={8} />
                        <Text>{lv.member.name.split(' ')[0]} 休</Text>
                      </HStack>
                    </Badge>
                  ))}
                </Flex>
              )}

              {/* Task Chips */}
              <VStack gap="0.5" align="stretch" flex="1" overflow="hidden">
                {dayTasks.slice(0, maxShow).map((r) => {
                  const isMs = r.effectiveType === 'milestone';
                  return (
                    <Flex
                      key={r.task.id}
                      align="center"
                      gap="1"
                      px="1.5"
                      py="0.5"
                      rounded="sm"
                      cursor="pointer"
                      fontSize="10px"
                      color="white"
                      overflow="hidden"
                      style={{
                        backgroundColor: isMs ? '#d97706' : r.resolvedColor,
                      }}
                      title={`${r.wbsNumber} ${r.task.title} (${r.progress}%)`}
                      onClick={() => openInspector(r.task.id)}
                    >
                      {isMs && <Diamond size={9} fill="white" style={{ flexShrink: 0 }} />}
                      <Text truncated flex="1" fontWeight="medium">
                        {r.task.title}
                      </Text>
                      {scope === 'week' && (
                        <Text fontSize="9px" fontFamily="mono" opacity={0.9} flexShrink={0}>
                          {r.progress}%
                        </Text>
                      )}
                    </Flex>
                  );
                })}
                {dayTasks.length > maxShow && (
                  <Text fontSize="9px" color="fg.muted" pl="1">
                    +{dayTasks.length - maxShow} 件
                  </Text>
                )}
              </VStack>
            </Flex>
          );
        })}
      </Grid>
    </Flex>
  );
};
