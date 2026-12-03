import React, { useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Collapse,
  Flex,
  Grid,
  HStack,
  IconButton,
  Input,
  NativeSelect,
  SegmentedControl,
  Text,
  Tooltip,
  VStack,
} from '@yamada-ui/react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Crosshair,
  Diamond,
  Filter,
  Flame,
  Link2,
  ListCollapse,
  Plus,
  RotateCcw,
  Rows3,
  Search,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import type { StatusFilter, ZoomLevel } from '../../domain/types';
import { todayISODate } from '../../domain/dateUtils';
import { isFilterActive } from '../../domain/wbs';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

const ZOOM_OPTIONS: Array<{ value: ZoomLevel; label: string; shortLabel: string }> = [
  { value: 'day', label: '日', shortLabel: '日' },
  { value: 'week', label: '週', shortLabel: '週' },
  { value: 'month', label: '月', shortLabel: '月' },
  { value: 'quarter', label: '四半期', shortLabel: 'Q' },
];

export const Toolbar: React.FC = () => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const addTask = useProjectStore((s) => s.addTask);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const shiftTasksBulk = useProjectStore((s) => s.shiftTasksBulk);
  const duplicateTasks = useProjectStore((s) => s.duplicateTasks);
  const deleteTasks = useProjectStore((s) => s.deleteTasks);

  const zoomLevel = useUiStore((s) => s.zoomLevel);
  const setZoomLevel = useUiStore((s) => s.setZoomLevel);
  const density = useUiStore((s) => s.density);
  const setDensity = useUiStore((s) => s.setDensity);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const toggleCriticalPath = useUiStore((s) => s.toggleCriticalPath);
  const showDependencies = useUiStore((s) => s.showDependencies);
  const toggleDependencies = useUiStore((s) => s.toggleDependencies);
  const showProgressLine = useUiStore((s) => s.showProgressLine);
  const toggleProgressLine = useUiStore((s) => s.toggleProgressLine);
  const progressLineDate = useUiStore((s) => s.progressLineDate);
  const setProgressLineDate = useUiStore((s) => s.setProgressLineDate);
  const filter = useUiStore((s) => s.filter);
  const setFilter = useUiStore((s) => s.setFilter);
  const resetFilter = useUiStore((s) => s.resetFilter);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const setSelectedTaskIds = useUiStore((s) => s.setSelectedTaskIds);
  const setEditingCell = useUiStore((s) => s.setEditingCell);
  const setFocusedCell = useUiStore((s) => s.setFocusedCell);
  const openInspector = useUiStore((s) => s.openInspector);
  const requestScrollToToday = useUiStore((s) => s.requestScrollToToday);
  const pushToast = useUiStore((s) => s.pushToast);

  const [mobilePanel, setMobilePanel] = useState<'none' | 'filter' | 'options'>('none');

  const toggleMobilePanel = (panel: 'filter' | 'options') => {
    setMobilePanel((cur) => (cur === panel ? 'none' : panel));
  };

  const members = currentProject?.members ?? [];
  const autoSchedule = currentProject?.settings.autoSchedule ?? true;
  const filtering = isFilterActive(filter);

  const handleQuickAdd = (type: 'task' | 'milestone', openSheetOnMobile = false) => {
    const afterTaskId =
      selectedTaskIds.length > 0 ? selectedTaskIds[selectedTaskIds.length - 1] : null;
    const created = addTask({ afterTaskId, type });
    if (created) {
      setSelectedTaskIds([created.id]);
      setFocusedCell({ taskId: created.id, column: 'title' });
      if (openSheetOnMobile && window.innerWidth < 768) {
        openInspector(created.id);
      } else {
        setEditingCell({ taskId: created.id, column: 'title' });
      }
    }
  };

  return (
    <Box
      flexShrink={0}
      borderBottomWidth="1px"
      borderColor="border"
      bg="bg.subtle"
      userSelect="none"
      zIndex={20}
    >
      {/* Main Row */}
      <Flex
        wrap="wrap"
        align="center"
        justify="space-between"
        gap={{ base: '1.5', sm: '2' }}
        px={{ base: '2.5', sm: '3' }}
        py={{ base: '1.5', sm: '2' }}
      >
        {/* Left: Create & Bulk Selection */}
        <HStack gap="1.5" flexWrap="wrap">
          <Tooltip content="タスクを追加 (Ctrl+Enter)">
            <Button
              size="xs"
              colorScheme="indigo"
              variant="solid"
              startIcon={<Plus size={14} />}
              onClick={() => handleQuickAdd('task', true)}
            >
              追加
            </Button>
          </Tooltip>

          <Tooltip content="マイルストーンを追加">
            <Button
              display={{ base: 'none', sm: 'inline-flex' }}
              size="xs"
              variant="outline"
              bg="bg"
              startIcon={<Diamond size={13} color="#f59e0b" />}
              onClick={() => handleQuickAdd('milestone', true)}
            >
              <Text display={{ base: 'none', xl: 'inline' }}>マイルストーン</Text>
            </Button>
          </Tooltip>

          {/* Mobile Filter Toggle */}
          <Tooltip content="検索・絞り込みフィルタ">
            <IconButton
              display={{ base: 'inline-flex', md: 'none' }}
              size="xs"
              variant={mobilePanel === 'filter' || filtering ? 'subtle' : 'outline'}
              colorScheme={mobilePanel === 'filter' || filtering ? 'indigo' : undefined}
              bg={mobilePanel === 'filter' || filtering ? undefined : 'bg'}
              aria-label="検索・絞り込みフィルタ"
              onClick={() => toggleMobilePanel('filter')}
              icon={<Filter size={14} />}
            />
          </Tooltip>

          {/* Mobile Chart Options Toggle (CP / Dependencies / Auto-schedule / Milestone) */}
          <Tooltip content="表示・チャートオプション">
            <IconButton
              display={{ base: 'inline-flex', md: 'none' }}
              size="xs"
              variant={mobilePanel === 'options' || showCriticalPath ? 'subtle' : 'outline'}
              colorScheme={
                mobilePanel === 'options'
                  ? 'indigo'
                  : showCriticalPath
                    ? 'rose'
                    : undefined
              }
              bg={mobilePanel === 'options' || showCriticalPath ? undefined : 'bg'}
              aria-label="表示・チャートオプション"
              onClick={() => toggleMobilePanel('options')}
              icon={<SlidersHorizontal size={14} />}
            />
          </Tooltip>

          {/* Bulk Action Bar */}
          {selectedTaskIds.length >= 2 && (
            <HStack
              gap="1"
              px="2"
              py="0.5"
              rounded="md"
              bg="indigo.subtle"
              borderWidth="1px"
              borderColor="indigo.muted"
            >
              <Badge size="sm" colorScheme="indigo" variant="solid">
                {selectedTaskIds.length}件選択
              </Badge>
              <Tooltip content="1日前へシフト">
                <IconButton
                  size="xs"
                  variant="ghost"
                  colorScheme="indigo"
                  aria-label="1日前へ"
                  icon={<ArrowLeft size={13} />}
                  onClick={() => {
                    shiftTasksBulk(selectedTaskIds, -1);
                    pushToast(`${selectedTaskIds.length}件を1日前へシフトしました`, 'info', true);
                  }}
                />
              </Tooltip>
              <Tooltip content="1日後へシフト">
                <IconButton
                  size="xs"
                  variant="ghost"
                  colorScheme="indigo"
                  aria-label="1日後へ"
                  icon={<ArrowRight size={13} />}
                  onClick={() => {
                    shiftTasksBulk(selectedTaskIds, 1);
                    pushToast(`${selectedTaskIds.length}件を1日後へシフトしました`, 'info', true);
                  }}
                />
              </Tooltip>
              <Tooltip content="複製 (Ctrl+D)">
                <IconButton
                  size="xs"
                  variant="ghost"
                  colorScheme="indigo"
                  aria-label="複製"
                  icon={<Copy size={13} />}
                  onClick={() => {
                    const ids = duplicateTasks(selectedTaskIds);
                    setSelectedTaskIds(ids);
                    pushToast(`${ids.length}件を複製しました`, 'success', true);
                  }}
                />
              </Tooltip>
              <Tooltip content="削除 (Delete)">
                <IconButton
                  size="xs"
                  variant="ghost"
                  colorScheme="red"
                  aria-label="削除"
                  icon={<Trash2 size={13} />}
                  onClick={() => {
                    const count = deleteTasks(selectedTaskIds);
                    clearSelection();
                    pushToast(`${count}件のタスクを削除しました`, 'info', true);
                  }}
                />
              </Tooltip>
              <IconButton
                size="xs"
                variant="ghost"
                aria-label="選択解除"
                icon={<X size={13} />}
                onClick={clearSelection}
              />
            </HStack>
          )}
        </HStack>

        {/* Center: Search & Filters (Desktop) */}
        <HStack display={{ base: 'none', md: 'flex' }} gap="1.5" flexWrap="wrap">
          <Box position="relative" w="170px">
            <Box
              position="absolute"
              left="2.5"
              top="50%"
              transform="translateY(-50%)"
              color="fg.subtle"
              pointerEvents="none"
              zIndex={1}
            >
              <Search size={13} />
            </Box>
            <Input
              size="xs"
              bg="bg"
              pl="7"
              pr={filter.search ? '6' : '2'}
              value={filter.search}
              onChange={(e) => setFilter({ search: e.target.value })}
              placeholder="タスクを検索..."
            />
            {filter.search && (
              <IconButton
                position="absolute"
                right="0.5"
                top="50%"
                transform="translateY(-50%)"
                size="xs"
                variant="ghost"
                aria-label="検索クリア"
                minW="5"
                h="5"
                icon={<X size={11} />}
                onClick={() => setFilter({ search: '' })}
              />
            )}
          </Box>

          <NativeSelect.Root
            size="xs"
            bg="bg"
            w="130px"
            value={filter.assigneeId}
            onChange={(e) => setFilter({ assigneeId: e.target.value })}
          >
            <NativeSelect.Option value="all">担当者: すべて</NativeSelect.Option>
            <NativeSelect.Option value="unassigned">未割り当て</NativeSelect.Option>
            {members.map((m) => (
              <NativeSelect.Option key={m.id} value={m.id}>
                {m.name}
              </NativeSelect.Option>
            ))}
          </NativeSelect.Root>

          <NativeSelect.Root
            size="xs"
            bg="bg"
            w="120px"
            value={filter.status}
            onChange={(e) => setFilter({ status: e.target.value as StatusFilter })}
          >
            <NativeSelect.Option value="all">状態: すべて</NativeSelect.Option>
            <NativeSelect.Option value="not_started">未着手 (0%)</NativeSelect.Option>
            <NativeSelect.Option value="in_progress">進行中</NativeSelect.Option>
            <NativeSelect.Option value="completed">完了 (100%)</NativeSelect.Option>
            <NativeSelect.Option value="overdue">期限超過</NativeSelect.Option>
          </NativeSelect.Root>

          {filtering && (
            <Button
              size="xs"
              variant="ghost"
              colorScheme="indigo"
              startIcon={<RotateCcw size={12} />}
              onClick={resetFilter}
            >
              解除
            </Button>
          )}
        </HStack>

        {/* Right: Zoom & View Controls */}
        <HStack gap="1.5">
          <SegmentedControl.Root
            size="sm"
            value={zoomLevel}
            onChange={(v) => setZoomLevel(v as ZoomLevel)}
          >
            {ZOOM_OPTIONS.map((z) => (
              <SegmentedControl.Item key={z.value} value={z.value} px={{ base: '2', sm: '2.5' }}>
                <Text as="span" display={{ base: 'inline', sm: 'none' }} fontSize="xs">
                  {z.shortLabel}
                </Text>
                <Text as="span" display={{ base: 'none', sm: 'inline' }} fontSize="xs">
                  {z.label}
                </Text>
              </SegmentedControl.Item>
            ))}
          </SegmentedControl.Root>

          <Tooltip content="今日へジャンプ (T)">
            <Button
              size="xs"
              variant="outline"
              bg="bg"
              startIcon={<Crosshair size={13} color="#f43f5e" />}
              onClick={requestScrollToToday}
            >
              <Text display={{ base: 'none', sm: 'inline' }}>今日</Text>
            </Button>
          </Tooltip>

          {/* Desktop Toggles */}
          <HStack display={{ base: 'none', md: 'flex' }} gap="1">
            <Tooltip content="イナズマ線（基準日に対する進み/遅れ）を表示">
              <Button
                size="xs"
                variant={showProgressLine ? 'subtle' : 'outline'}
                colorScheme={showProgressLine ? 'amber' : undefined}
                bg={showProgressLine ? undefined : 'bg'}
                startIcon={<TrendingUp size={13} />}
                onClick={toggleProgressLine}
              >
                <Text display={{ base: 'none', xl: 'inline' }}>イナズマ線</Text>
              </Button>
            </Tooltip>

            {showProgressLine && (
              <Input
                type="date"
                size="xs"
                w="116px"
                bg="bg"
                title="イナズマ線の基準日（既定: 今日）"
                value={progressLineDate ?? todayISODate()}
                onChange={(e) => setProgressLineDate(e.target.value || null)}
              />
            )}

            <Tooltip content="クリティカルパス強調表示">
              <Button
                size="xs"
                variant={showCriticalPath ? 'subtle' : 'outline'}
                colorScheme={showCriticalPath ? 'rose' : undefined}
                bg={showCriticalPath ? undefined : 'bg'}
                startIcon={<Flame size={13} />}
                onClick={toggleCriticalPath}
              >
                <Text display={{ base: 'none', xl: 'inline' }}>CP</Text>
              </Button>
            </Tooltip>

            <Tooltip content="依存関係矢印の表示切替">
              <IconButton
                size="xs"
                variant={showDependencies ? 'subtle' : 'outline'}
                colorScheme={showDependencies ? 'indigo' : undefined}
                bg={showDependencies ? undefined : 'bg'}
                aria-label="依存関係矢印切替"
                icon={<Link2 size={13} />}
                onClick={toggleDependencies}
              />
            </Tooltip>

            <Tooltip
              content={
                autoSchedule
                  ? '自動スケジュール連動 ON'
                  : '自動スケジュール連動 OFF（手動調整モード）'
              }
            >
              <Button
                size="xs"
                variant={autoSchedule ? 'subtle' : 'outline'}
                colorScheme={autoSchedule ? 'emerald' : undefined}
                bg={autoSchedule ? undefined : 'bg'}
                startIcon={<Zap size={13} />}
                onClick={() => {
                  updateProjectSettings({ autoSchedule: !autoSchedule });
                  pushToast(
                    !autoSchedule
                      ? '自動スケジュール連動を ON にしました'
                      : '自動スケジュール連動を OFF にしました（違反矢印を警告表示）',
                    'info'
                  );
                }}
              >
                <Text display={{ base: 'none', xl: 'inline' }}>連動</Text>
              </Button>
            </Tooltip>

            <Tooltip
              content={density === 'comfortable' ? 'コンパクト表示へ切替' : '標準行高へ切替'}
            >
              <IconButton
                size="xs"
                variant="outline"
                bg="bg"
                aria-label="行密度切替"
                icon={density === 'comfortable' ? <ListCollapse size={13} /> : <Rows3 size={13} />}
                onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
              />
            </Tooltip>
          </HStack>
        </HStack>
      </Flex>

      {/* Collapsible Mobile Panels (Filter / Chart Options separated) */}
      <Box display={{ base: 'block', md: 'none' }}>
        {/* Filter Panel */}
        <Collapse open={mobilePanel === 'filter'}>
          <VStack
            gap="2"
            px="2.5"
            pb="2.5"
            pt="1.5"
            borderTopWidth="1px"
            borderColor="border.subtle"
            align="stretch"
          >
            <HStack gap="1.5">
              <Box position="relative" flex="1">
                <Box
                  position="absolute"
                  left="2.5"
                  top="50%"
                  transform="translateY(-50%)"
                  color="fg.subtle"
                  pointerEvents="none"
                  zIndex={1}
                >
                  <Search size={13} />
                </Box>
                <Input
                  size="sm"
                  bg="bg"
                  pl="8"
                  fontSize="md"
                  value={filter.search}
                  onChange={(e) => setFilter({ search: e.target.value })}
                  placeholder="タスクを検索..."
                />
              </Box>
              {filtering && (
                <Button size="sm" variant="subtle" colorScheme="indigo" onClick={resetFilter}>
                  解除
                </Button>
              )}
            </HStack>

            <Grid templateColumns="repeat(2, 1fr)" gap="1.5">
              <NativeSelect.Root
                size="sm"
                bg="bg"
                value={filter.assigneeId}
                onChange={(e) => setFilter({ assigneeId: e.target.value })}
              >
                <NativeSelect.Option value="all">担当者: すべて</NativeSelect.Option>
                <NativeSelect.Option value="unassigned">未割り当て</NativeSelect.Option>
                {members.map((m) => (
                  <NativeSelect.Option key={m.id} value={m.id}>
                    {m.name}
                  </NativeSelect.Option>
                ))}
              </NativeSelect.Root>

              <NativeSelect.Root
                size="sm"
                bg="bg"
                value={filter.status}
                onChange={(e) => setFilter({ status: e.target.value as StatusFilter })}
              >
                <NativeSelect.Option value="all">状態: すべて</NativeSelect.Option>
                <NativeSelect.Option value="not_started">未着手 (0%)</NativeSelect.Option>
                <NativeSelect.Option value="in_progress">進行中</NativeSelect.Option>
                <NativeSelect.Option value="completed">完了 (100%)</NativeSelect.Option>
                <NativeSelect.Option value="overdue">期限超過</NativeSelect.Option>
              </NativeSelect.Root>
            </Grid>
          </VStack>
        </Collapse>

        {/* Chart & Schedule Options Panel */}
        <Collapse open={mobilePanel === 'options'}>
          <VStack
            gap="2"
            px="2.5"
            pb="2.5"
            pt="1.5"
            borderTopWidth="1px"
            borderColor="border.subtle"
            align="stretch"
          >
            <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
              表示・スケジュール操作
            </Text>
            <HStack gap="1.5" flexWrap="wrap">
              <Button
                size="xs"
                variant={showProgressLine ? 'subtle' : 'outline'}
                colorScheme={showProgressLine ? 'amber' : undefined}
                bg={showProgressLine ? undefined : 'bg'}
                startIcon={<TrendingUp size={13} />}
                onClick={toggleProgressLine}
              >
                イナズマ線
              </Button>
              <Button
                size="xs"
                variant={showCriticalPath ? 'subtle' : 'outline'}
                colorScheme={showCriticalPath ? 'rose' : undefined}
                bg={showCriticalPath ? undefined : 'bg'}
                startIcon={<Flame size={13} />}
                onClick={toggleCriticalPath}
              >
                クリティカルパス
              </Button>
              <Button
                size="xs"
                variant={showDependencies ? 'subtle' : 'outline'}
                colorScheme={showDependencies ? 'indigo' : undefined}
                bg={showDependencies ? undefined : 'bg'}
                startIcon={<Link2 size={13} />}
                onClick={toggleDependencies}
              >
                依存線
              </Button>
              <Button
                size="xs"
                variant={autoSchedule ? 'subtle' : 'outline'}
                colorScheme={autoSchedule ? 'emerald' : undefined}
                bg={autoSchedule ? undefined : 'bg'}
                startIcon={<Zap size={13} />}
                onClick={() => {
                  updateProjectSettings({ autoSchedule: !autoSchedule });
                  pushToast(
                    !autoSchedule
                      ? '自動スケジュール連動を ON にしました'
                      : '自動スケジュール連動を OFF にしました（違反矢印を警告表示）',
                    'info'
                  );
                }}
              >
                自動連動
              </Button>
              <Button
                size="xs"
                variant="outline"
                bg="bg"
                startIcon={<Diamond size={13} color="#f59e0b" />}
                onClick={() => {
                  setMobilePanel('none');
                  handleQuickAdd('milestone', true);
                }}
              >
                + マイルストーン
              </Button>
              <Button
                size="xs"
                variant="outline"
                bg="bg"
                startIcon={
                  density === 'comfortable' ? <ListCollapse size={13} /> : <Rows3 size={13} />
                }
                onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
              >
                {density === 'comfortable' ? 'コンパクト表示' : '標準行高'}
              </Button>
            </HStack>
            {showProgressLine && (
              <HStack gap="1.5" pt="1">
                <Text fontSize="11px" color="fg.muted" flexShrink={0}>
                  イナズマ線基準日:
                </Text>
                <Input
                  type="date"
                  size="xs"
                  flex="1"
                  minW="0"
                  bg="bg"
                  value={progressLineDate ?? todayISODate()}
                  onChange={(e) => setProgressLineDate(e.target.value || null)}
                />
                {progressLineDate && (
                  <Button
                    size="xs"
                    variant="ghost"
                    flexShrink={0}
                    onClick={() => setProgressLineDate(null)}
                  >
                    今日
                  </Button>
                )}
              </HStack>
            )}
          </VStack>
        </Collapse>
      </Box>
    </Box>
  );
};
