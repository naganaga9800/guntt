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
  Popover,
  SegmentedControl,
  Text,
  Tooltip,
  VStack,
} from '@yamada-ui/react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Copy,
  Crosshair,
  Diamond,
  Filter,
  Flame,
  Layers,
  Link2,
  ListCollapse,
  Palette,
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
import type {
  ColorByOption,
  CustomFieldDefinition,
  CustomFilterRule,
  FilterOperator,
  GroupByOption,
  StatusFilter,
  ZoomLevel,
} from '../../domain/types';
import { todayISODate } from '../../domain/dateUtils';
import { generateId } from '../../domain/id';
import { isFilterActive } from '../../domain/wbs';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

const ZOOM_OPTIONS: Array<{ value: ZoomLevel; label: string; shortLabel: string }> = [
  { value: 'day', label: '日', shortLabel: '日' },
  { value: 'week', label: '週', shortLabel: '週' },
  { value: 'month', label: '月', shortLabel: '月' },
  { value: 'quarter', label: '四半期', shortLabel: 'Q' },
];

const OPERATOR_LABELS: Array<{ value: FilterOperator; label: string }> = [
  { value: 'equals', label: '一致 (=)' },
  { value: 'not_equals', label: '不一致 (≠)' },
  { value: 'contains', label: '含む' },
  { value: 'gte', label: '以上 (≥)' },
  { value: 'lte', label: '以下 (≤)' },
  { value: 'is_empty', label: '空' },
  { value: 'is_not_empty', label: '空でない' },
];

function encodeGroupBy(opt: GroupByOption): string {
  return opt.kind === 'customField' ? `cf:${opt.fieldId}` : opt.kind;
}

function decodeGroupBy(raw: string): GroupByOption {
  if (raw.startsWith('cf:')) return { kind: 'customField', fieldId: raw.slice(3) };
  if (raw === 'assignee' || raw === 'status') return { kind: raw };
  return { kind: 'wbs' };
}

function encodeColorBy(opt: ColorByOption): string {
  return opt.kind === 'customField' ? `cf:${opt.fieldId}` : opt.kind;
}

function decodeColorBy(raw: string): ColorByOption {
  if (raw.startsWith('cf:')) return { kind: 'customField', fieldId: raw.slice(3) };
  if (raw === 'assignee' || raw === 'variance') return { kind: raw };
  return { kind: 'task' };
}

export const Toolbar: React.FC = () => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const addTask = useProjectStore((s) => s.addTask);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const shiftTasksBulk = useProjectStore((s) => s.shiftTasksBulk);
  const duplicateTasks = useProjectStore((s) => s.duplicateTasks);
  const deleteTasks = useProjectStore((s) => s.deleteTasks);
  const saveViewPreset = useProjectStore((s) => s.saveViewPreset);
  const deleteViewPreset = useProjectStore((s) => s.deleteViewPreset);

  const zoomLevel = useUiStore((s) => s.zoomLevel);
  const setZoomLevel = useUiStore((s) => s.setZoomLevel);
  const viewMode = useUiStore((s) => s.viewMode);
  const density = useUiStore((s) => s.density);
  const setDensity = useUiStore((s) => s.setDensity);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const toggleCriticalPath = useUiStore((s) => s.toggleCriticalPath);
  const showDependencies = useUiStore((s) => s.showDependencies);
  const toggleDependencies = useUiStore((s) => s.toggleDependencies);
  const showBaseline = useUiStore((s) => s.showBaseline);
  const showProgressLine = useUiStore((s) => s.showProgressLine);
  const toggleProgressLine = useUiStore((s) => s.toggleProgressLine);
  const showWorkload = useUiStore((s) => s.showWorkload);
  const toggleWorkload = useUiStore((s) => s.toggleWorkload);
  const progressLineDate = useUiStore((s) => s.progressLineDate);
  const setProgressLineDate = useUiStore((s) => s.setProgressLineDate);
  const groupBy = useUiStore((s) => s.groupBy);
  const setGroupBy = useUiStore((s) => s.setGroupBy);
  const colorBy = useUiStore((s) => s.colorBy);
  const setColorBy = useUiStore((s) => s.setColorBy);
  const applySavedView = useUiStore((s) => s.applySavedView);
  const filter = useUiStore((s) => s.filter);
  const setFilter = useUiStore((s) => s.setFilter);
  const addCustomFilterRule = useUiStore((s) => s.addCustomFilterRule);
  const updateCustomFilterRule = useUiStore((s) => s.updateCustomFilterRule);
  const removeCustomFilterRule = useUiStore((s) => s.removeCustomFilterRule);
  const resetFilter = useUiStore((s) => s.resetFilter);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const clearSelection = useUiStore((s) => s.clearSelection);
  const setSelectedTaskIds = useUiStore((s) => s.setSelectedTaskIds);
  const setEditingCell = useUiStore((s) => s.setEditingCell);
  const setFocusedCell = useUiStore((s) => s.setFocusedCell);
  const openInspector = useUiStore((s) => s.openInspector);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const requestScrollToToday = useUiStore((s) => s.requestScrollToToday);
  const pushToast = useUiStore((s) => s.pushToast);

  const [mobilePanel, setMobilePanel] = useState<'none' | 'filter' | 'options'>('none');
  const [newViewName, setNewViewName] = useState('');

  const toggleMobilePanel = (panel: 'filter' | 'options') => {
    setMobilePanel((cur) => (cur === panel ? 'none' : panel));
  };

  const members = currentProject?.members ?? [];
  const customFieldDefs = currentProject?.customFieldDefs ?? [];
  const selectCustomFields = customFieldDefs.filter(
    (d) => (d.type === 'select' || d.type === 'multi_select') && (d.options?.length ?? 0) > 0
  );
  const savedViews = currentProject?.savedViews ?? [];
  const autoSchedule = currentProject?.settings.autoSchedule ?? true;
  const filtering = isFilterActive(filter);
  const hasCustomViewStyling = groupBy.kind !== 'wbs' || colorBy.kind !== 'task';

  const handleAddRule = () => {
    const firstDef = customFieldDefs[0];
    if (!firstDef) {
      pushToast('先に「設定 > カスタム項目」で項目を追加してください', 'info');
      setActiveModal('settings');
      return;
    }
    const defaultVal =
      firstDef.type === 'select' || firstDef.type === 'multi_select'
        ? firstDef.options?.[0]?.id ?? ''
        : firstDef.type === 'checkbox'
          ? true
          : '';
    addCustomFilterRule({
      id: generateId('flt'),
      fieldId: firstDef.id,
      operator: firstDef.type === 'text' ? 'contains' : 'equals',
      value: defaultVal,
    });
  };

  const handleSaveView = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newViewName.trim();
    if (!name) return;
    const saved = saveViewPreset({
      name,
      viewMode,
      groupBy,
      colorBy,
      customFilters: filter.customFilters.map((r) => ({ ...r })),
      showProgressLine,
      showBaseline,
    });
    if (saved) {
      setNewViewName('');
      pushToast(`ビュー「${saved.name}」を保存しました`, 'success');
    }
  };

  const renderCustomFiltersAndViews = () => (
    <VStack gap="2.5" align="stretch">
      {/* Custom Field Compound Filters */}
      <VStack gap="1.5" align="stretch">
        <Flex align="center" justify="space-between" gap="2">
          <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
            カスタム項目フィルタ（AND 条件）
          </Text>
          <Button
            size="xs"
            variant="ghost"
            colorScheme="indigo"
            startIcon={<Plus size={12} />}
            onClick={handleAddRule}
          >
            条件追加
          </Button>
        </Flex>

        {customFieldDefs.length === 0 ? (
          <Text fontSize="11px" color="fg.subtle">
            カスタム項目がありません。「設定」から追加できます。
          </Text>
        ) : filter.customFilters.length === 0 ? (
          <Text fontSize="11px" color="fg.subtle">
            条件なし（すべてのタスクを表示）
          </Text>
        ) : (
          <VStack gap="1.5" align="stretch">
            {filter.customFilters.map((rule) => (
              <CustomFilterRuleRow
                key={rule.id}
                rule={rule}
                defs={customFieldDefs}
                onUpdate={(patch) => updateCustomFilterRule(rule.id, patch)}
                onRemove={() => removeCustomFilterRule(rule.id)}
              />
            ))}
          </VStack>
        )}
      </VStack>

      {/* Saved Views */}
      <VStack
        gap="1.5"
        align="stretch"
        pt="2"
        borderTopWidth="1px"
        borderColor="border.subtle"
      >
        <HStack gap="1">
          <Bookmark size={12} />
          <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
            保存済みビュー（フィルタ・グループ・色分け）
          </Text>
        </HStack>

        {savedViews.length > 0 && (
          <VStack gap="1" align="stretch" maxH="120px" overflowY="auto">
            {savedViews.map((vw) => (
              <Flex
                key={vw.id}
                align="center"
                justify="space-between"
                gap="1"
                px="2"
                py="1"
                rounded="sm"
                bg="bg.subtle"
                borderWidth="1px"
                borderColor="border.subtle"
              >
                <Button
                  size="xs"
                  variant="ghost"
                  flex="1"
                  minW="0"
                  justifyContent="flex-start"
                  px="1"
                  onClick={() => {
                    applySavedView(vw);
                    pushToast(`ビュー「${vw.name}」を適用しました`, 'info');
                  }}
                >
                  <Text fontSize="xs" truncated>
                    {vw.name}
                  </Text>
                </Button>
                <IconButton
                  size="xs"
                  variant="ghost"
                  colorScheme="red"
                  flexShrink={0}
                  aria-label="ビュー削除"
                  icon={<Trash2 size={12} />}
                  onClick={() => deleteViewPreset(vw.id)}
                />
              </Flex>
            ))}
          </VStack>
        )}

        <Box as="form" onSubmit={handleSaveView}>
          <HStack gap="1">
            <Input
              size="xs"
              flex="1"
              minW="0"
              bg="bg"
              enterKeyHint="done"
              fontSize={{ base: 'md', sm: 'xs' }}
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              placeholder="現在の設定をビュー保存..."
            />
            <Button
              type="submit"
              size="xs"
              colorScheme="indigo"
              variant="subtle"
              flexShrink={0}
              disabled={!newViewName.trim()}
            >
              保存
            </Button>
          </HStack>
        </Box>
      </VStack>
    </VStack>
  );

  const renderGroupAndColorControls = (selectSize: 'xs' | 'sm') => (
    <VStack gap="2" align="stretch">
      <Box>
        <HStack gap="1" mb="1">
          <Layers size={12} />
          <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
            グルーピング
          </Text>
        </HStack>
        <NativeSelect.Root
          size={selectSize}
          bg="bg"
          value={encodeGroupBy(groupBy)}
          onChange={(e) => setGroupBy(decodeGroupBy(e.target.value))}
        >
          <NativeSelect.Option value="wbs">WBS 階層（既定）</NativeSelect.Option>
          <NativeSelect.Option value="assignee">担当者別</NativeSelect.Option>
          <NativeSelect.Option value="status">進捗状態別</NativeSelect.Option>
          {customFieldDefs.map((d) => (
            <NativeSelect.Option key={d.id} value={`cf:${d.id}`}>
              項目: {d.name}
            </NativeSelect.Option>
          ))}
        </NativeSelect.Root>
      </Box>

      <Box>
        <HStack gap="1" mb="1">
          <Palette size={12} />
          <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
            バー色分け（Color-by）
          </Text>
        </HStack>
        <NativeSelect.Root
          size={selectSize}
          bg="bg"
          value={encodeColorBy(colorBy)}
          onChange={(e) => setColorBy(decodeColorBy(e.target.value))}
        >
          <NativeSelect.Option value="task">タスク個別色（既定）</NativeSelect.Option>
          <NativeSelect.Option value="assignee">担当者カラー</NativeSelect.Option>
          <NativeSelect.Option value="variance">予実ステータス（順調/遅延/超過）</NativeSelect.Option>
          {selectCustomFields.map((d) => (
            <NativeSelect.Option key={d.id} value={`cf:${d.id}`}>
              項目: {d.name}
            </NativeSelect.Option>
          ))}
        </NativeSelect.Root>
      </Box>

      {hasCustomViewStyling && (
        <Button
          size="xs"
          variant="ghost"
          colorScheme="indigo"
          alignSelf="flex-end"
          onClick={() => {
            setGroupBy({ kind: 'wbs' });
            setColorBy({ kind: 'task' });
          }}
        >
          既定に戻す
        </Button>
      )}
    </VStack>
  );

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

          {/* Mobile Chart Options Toggle (CP / Dependencies / Auto-schedule / Group / Color / Milestone) */}
          <Tooltip content="表示・チャートオプション">
            <IconButton
              display={{ base: 'inline-flex', md: 'none' }}
              size="xs"
              variant={
                mobilePanel === 'options' ||
                showCriticalPath ||
                showProgressLine ||
                hasCustomViewStyling
                  ? 'subtle'
                  : 'outline'
              }
              colorScheme={
                mobilePanel === 'options' || hasCustomViewStyling
                  ? 'indigo'
                  : showCriticalPath
                    ? 'rose'
                    : showProgressLine
                      ? 'amber'
                      : undefined
              }
              bg={
                mobilePanel === 'options' ||
                showCriticalPath ||
                showProgressLine ||
                hasCustomViewStyling
                  ? undefined
                  : 'bg'
              }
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
            rootProps={{ w: '130px', flexShrink: 0 }}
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
            rootProps={{ w: '120px', flexShrink: 0 }}
            value={filter.status}
            onChange={(e) => setFilter({ status: e.target.value as StatusFilter })}
          >
            <NativeSelect.Option value="all">状態: すべて</NativeSelect.Option>
            <NativeSelect.Option value="not_started">未着手 (0%)</NativeSelect.Option>
            <NativeSelect.Option value="in_progress">進行中</NativeSelect.Option>
            <NativeSelect.Option value="completed">完了 (100%)</NativeSelect.Option>
            <NativeSelect.Option value="overdue">期限超過</NativeSelect.Option>
          </NativeSelect.Root>

          {/* Advanced Custom Filters & Saved Views Popover */}
          <Popover.Root>
            <Popover.Trigger>
              <Button
                size="xs"
                variant={filter.customFilters.length > 0 ? 'subtle' : 'outline'}
                colorScheme={filter.customFilters.length > 0 ? 'indigo' : undefined}
                bg={filter.customFilters.length > 0 ? undefined : 'bg'}
                startIcon={<Filter size={12} />}
              >
                <Text display={{ base: 'none', xl: 'inline' }}>詳細フィルタ</Text>
                {filter.customFilters.length > 0 && (
                  <Badge size="sm" colorScheme="indigo" variant="solid" ml="1">
                    {filter.customFilters.length}
                  </Badge>
                )}
              </Button>
            </Popover.Trigger>
            <Popover.Content w="360px" zIndex={60}>
              <Popover.Body p="3">{renderCustomFiltersAndViews()}</Popover.Body>
            </Popover.Content>
          </Popover.Root>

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
            {/* Grouping & Color-by Popover (Separate from Filters) */}
            <Popover.Root>
              <Popover.Trigger>
                <Button
                  size="xs"
                  variant={hasCustomViewStyling ? 'subtle' : 'outline'}
                  colorScheme={hasCustomViewStyling ? 'indigo' : undefined}
                  bg={hasCustomViewStyling ? undefined : 'bg'}
                  startIcon={<Layers size={13} />}
                  title="グルーピング・バー色分け"
                >
                  <Text display={{ base: 'none', xl: 'inline' }}>表示分類</Text>
                </Button>
              </Popover.Trigger>
              <Popover.Content w="270px" zIndex={60}>
                <Popover.Body p="3">{renderGroupAndColorControls('xs')}</Popover.Body>
              </Popover.Content>
            </Popover.Root>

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

            <Tooltip content="リソース・負荷ヒートマップを表示 (S1)">
              <Button
                size="xs"
                variant={showWorkload ? 'subtle' : 'outline'}
                colorScheme={showWorkload ? 'indigo' : undefined}
                bg={showWorkload ? undefined : 'bg'}
                startIcon={<Activity size={13} />}
                onClick={toggleWorkload}
              >
                <Text display={{ base: 'none', xl: 'inline' }}>負荷</Text>
              </Button>
            </Tooltip>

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

            <Box pt="1.5" borderTopWidth="1px" borderColor="border.subtle">
              {renderCustomFiltersAndViews()}
            </Box>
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
                variant={showWorkload ? 'subtle' : 'outline'}
                colorScheme={showWorkload ? 'indigo' : undefined}
                bg={showWorkload ? undefined : 'bg'}
                startIcon={<Activity size={13} />}
                onClick={toggleWorkload}
              >
                リソース負荷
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

            <Box pt="1.5" borderTopWidth="1px" borderColor="border.subtle">
              {renderGroupAndColorControls('sm')}
            </Box>
          </VStack>
        </Collapse>
      </Box>
    </Box>
  );
};

/* --- Custom Filter Rule Row Helper --- */

const CustomFilterRuleRow: React.FC<{
  rule: CustomFilterRule;
  defs: CustomFieldDefinition[];
  onUpdate: (patch: Partial<CustomFilterRule>) => void;
  onRemove: () => void;
}> = ({ rule, defs, onUpdate, onRemove }) => {
  const def = defs.find((d) => d.id === rule.fieldId) ?? defs[0];
  const needsValue = rule.operator !== 'is_empty' && rule.operator !== 'is_not_empty';

  return (
    <HStack gap="1" align="center">
      <NativeSelect.Root
        size="xs"
        rootProps={{ w: '92px', flexShrink: 0 }}
        bg="bg"
        value={rule.fieldId}
        onChange={(e) => {
          const nextDef = defs.find((d) => d.id === e.target.value);
          const nextVal =
            nextDef?.type === 'select' || nextDef?.type === 'multi_select'
              ? nextDef.options?.[0]?.id ?? ''
              : nextDef?.type === 'checkbox'
                ? true
                : '';
          onUpdate({ fieldId: e.target.value, value: nextVal });
        }}
      >
        {defs.map((d) => (
          <NativeSelect.Option key={d.id} value={d.id}>
            {d.name}
          </NativeSelect.Option>
        ))}
      </NativeSelect.Root>

      <NativeSelect.Root
        size="xs"
        rootProps={{ w: '84px', flexShrink: 0 }}
        bg="bg"
        value={rule.operator}
        onChange={(e) => onUpdate({ operator: e.target.value as FilterOperator })}
      >
        {OPERATOR_LABELS.map((op) => (
          <NativeSelect.Option key={op.value} value={op.value}>
            {op.label}
          </NativeSelect.Option>
        ))}
      </NativeSelect.Root>

      {needsValue ? (
        def?.type === 'select' || def?.type === 'multi_select' ? (
          <NativeSelect.Root
            size="xs"
            rootProps={{ flex: '1', minW: '0' }}
            bg="bg"
            value={String(rule.value ?? '')}
            onChange={(e) => onUpdate({ value: e.target.value })}
          >
            <NativeSelect.Option value="">選択...</NativeSelect.Option>
            {(def.options ?? []).map((opt) => (
              <NativeSelect.Option key={opt.id} value={opt.id}>
                {opt.label}
              </NativeSelect.Option>
            ))}
          </NativeSelect.Root>
        ) : def?.type === 'checkbox' ? (
          <NativeSelect.Root
            size="xs"
            rootProps={{ flex: '1', minW: '0' }}
            bg="bg"
            value={rule.value === true || rule.value === 'true' ? 'true' : 'false'}
            onChange={(e) => onUpdate({ value: e.target.value === 'true' })}
          >
            <NativeSelect.Option value="true">チェックあり</NativeSelect.Option>
            <NativeSelect.Option value="false">チェックなし</NativeSelect.Option>
          </NativeSelect.Root>
        ) : (
          <Input
            size="xs"
            flex="1"
            minW="0"
            bg="bg"
            type={def?.type === 'number' ? 'number' : def?.type === 'date' ? 'date' : 'text'}
            enterKeyHint="done"
            fontSize={{ base: 'md', sm: 'xs' }}
            value={String(rule.value ?? '')}
            onChange={(e) =>
              onUpdate({
                value: def?.type === 'number' ? Number(e.target.value) : e.target.value,
              })
            }
            placeholder="値..."
          />
        )
      ) : (
        <Box flex="1" />
      )}

      <IconButton
        size="xs"
        variant="ghost"
        colorScheme="red"
        flexShrink={0}
        aria-label="条件削除"
        icon={<X size={12} />}
        onClick={onRemove}
      />
    </HStack>
  );
};
