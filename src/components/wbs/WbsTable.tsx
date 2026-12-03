import React, { useEffect, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Center,
  Checkbox,
  Flex,
  HStack,
  IconButton,
  Input,
  Popover,
  Progress,
  Text,
  Tooltip,
  VStack,
} from '@yamada-ui/react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns3,
  Diamond,
  Flame,
  FolderKanban,
  GripVertical,
  PanelRightOpen,
  Pin,
  Plus,
  UserPlus,
} from 'lucide-react';
import type {
  CustomFieldDefinition,
  CustomFieldValue,
  DisplayRow,
  FixedWbsColumnKey,
  Member,
  WbsColumnKey,
} from '../../domain/types';
import { formatShortDate } from '../../domain/dateUtils';
import { formatVarianceDays } from '../../domain/variance';
import { formatCustomFieldValue } from '../../domain/customFields';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

interface WbsTableProps {
  rows: DisplayRow[];
  rowHeight: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  scrollTop: number;
  viewportHeight: number;
  compactMobileSplit?: boolean;
}

type DropPosition = 'before' | 'inside' | 'after';
type MoveDirection = 'down' | 'up';

const TOGGLEABLE_COLUMNS: Array<{ key: FixedWbsColumnKey; label: string }> = [
  { key: 'wbs', label: 'WBS番号' },
  { key: 'assignee', label: '担当' },
  { key: 'startDate', label: '開始日' },
  { key: 'endDate', label: '終了日' },
  { key: 'duration', label: '営業日' },
  { key: 'variance', label: '予実差 (Δ)' },
  { key: 'actualStartDate', label: '実績開始日' },
  { key: 'actualEndDate', label: '実績終了日' },
  { key: 'float', label: '余裕日 (TF/FF)' },
  { key: 'estimatedHours', label: '見積工数 (h)' },
  { key: 'progress', label: '進捗 (%)' },
];

const DEFAULT_COL_WIDTHS: Record<string, number> = {
  wbs: 44,
  title: 180,
  assignee: 80,
  startDate: 74,
  endDate: 74,
  duration: 48,
  variance: 52,
  actualStartDate: 74,
  actualEndDate: 74,
  float: 62,
  estimatedHours: 58,
  progress: 64,
};

export const WbsTable: React.FC<WbsTableProps> = ({
  rows,
  rowHeight,
  scrollContainerRef,
  onScroll,
  scrollTop,
  viewportHeight,
  compactMobileSplit = false,
}) => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const addTask = useProjectStore((s) => s.addTask);
  const updateTask = useProjectStore((s) => s.updateTask);
  const updateTaskCustomField = useProjectStore((s) => s.updateTaskCustomField);
  const updateCustomFieldDef = useProjectStore((s) => s.updateCustomFieldDef);
  const toggleCollapse = useProjectStore((s) => s.toggleCollapse);
  const setAllCollapsed = useProjectStore((s) => s.setAllCollapsed);
  const moveTask = useProjectStore((s) => s.moveTask);
  const addMember = useProjectStore((s) => s.addMember);

  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const selectTask = useUiStore((s) => s.selectTask);
  const focusedCell = useUiStore((s) => s.focusedCell);
  const setFocusedCell = useUiStore((s) => s.setFocusedCell);
  const editingCell = useUiStore((s) => s.editingCell);
  const setEditingCell = useUiStore((s) => s.setEditingCell);
  const openInspector = useUiStore((s) => s.openInspector);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const groupBy = useUiStore((s) => s.groupBy);
  const hiddenColumns = useUiStore((s) => s.hiddenColumns);
  const toggleColumnVisibility = useUiStore((s) => s.toggleColumnVisibility);
  const columnWidths = useUiStore((s) => s.columnWidths);
  const setColumnWidth = useUiStore((s) => s.setColumnWidth);
  const pushToast = useUiStore((s) => s.pushToast);

  const headerScrollRef = useRef<HTMLDivElement>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    taskId: string;
    position: DropPosition;
  } | null>(null);
  const [newMemberName, setNewMemberName] = useState('');

  const members = currentProject?.members ?? [];
  const memberMap = new Map<string, Member>(members.map((m) => [m.id, m]));
  const allCustomFields: CustomFieldDefinition[] = [
    ...(currentProject?.customFieldDefs ?? []),
  ].sort((a, b) => a.order - b.order);
  const visibleCustomFields = allCustomFields.filter((d) => d.visibleInTable);

  const isColVisible = (col: FixedWbsColumnKey) => !hiddenColumns.includes(col);
  const getColWidth = (colKey: string, fallback = 96) =>
    columnWidths[colKey] ?? DEFAULT_COL_WIDTHS[colKey] ?? fallback;

  const taskRows = rows.filter(
    (r): r is Exclude<DisplayRow, { rowKind: 'group' }> => r.rowKind !== 'group'
  );
  const orderedIds = taskRows.map((r) => r.task.id);
  const anyExpanded = taskRows.some((r) => r.hasChildren && !r.task.collapsed);
  const isGrouped = groupBy.kind !== 'wbs';

  const finishEditAndMove = (
    taskId: string,
    column: WbsColumnKey,
    direction?: MoveDirection
  ) => {
    setEditingCell(null);
    if (!direction) return;
    const idx = orderedIds.indexOf(taskId);
    if (idx < 0) return;
    const nextIdx =
      direction === 'down'
        ? Math.min(orderedIds.length - 1, idx + 1)
        : Math.max(0, idx - 1);
    const nextTaskId = orderedIds[nextIdx];
    if (nextTaskId) {
      setFocusedCell({ taskId: nextTaskId, column });
      selectTask(nextTaskId, 'replace', orderedIds);
    }
  };

  const handleStartColumnResize = (
    e: React.PointerEvent,
    colKey: string,
    initialWidth: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const onMove = (ev: PointerEvent) => {
      setColumnWidth(colKey, initialWidth + (ev.clientX - startX));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // 仮想スクロール範囲
  const overscan = 8;
  const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil((viewportHeight || 700) / rowHeight) + overscan * 2;
  const endIdx = Math.min(rows.length, startIdx + visibleCount);
  const visibleSlice = rows.slice(startIdx, endIdx);
  const topSpacer = startIdx * rowHeight;
  const bottomSpacer = Math.max(0, (rows.length - endIdx) * rowHeight);

  const handleBodyScroll = () => {
    if (headerScrollRef.current && scrollContainerRef.current) {
      headerScrollRef.current.scrollLeft = scrollContainerRef.current.scrollLeft;
    }
    onScroll();
  };

  const handleRowClick = (e: React.MouseEvent, taskId: string, column: WbsColumnKey) => {
    setFocusedCell({ taskId, column });
    if (e.shiftKey) {
      selectTask(taskId, 'range', orderedIds);
    } else if (e.ctrlKey || e.metaKey) {
      selectTask(taskId, 'toggle', orderedIds);
    } else {
      selectTask(taskId, 'replace', orderedIds);
    }
  };

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    const lastId = taskRows.length > 0 ? taskRows[taskRows.length - 1].task.id : null;
    const created = addTask({ afterTaskId: lastId, parentId: null, title });
    if (created) {
      setQuickTitle('');
      selectTask(created.id, 'replace');
      setFocusedCell({ taskId: created.id, column: 'title' });
    }
  };

  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    setDragTaskId(taskId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleDragOverRow = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!dragTaskId || dragTaskId === targetId) {
      setDropIndicator(null);
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    let position: DropPosition = 'inside';
    if (ratio < 0.28) position = 'before';
    else if (ratio > 0.72) position = 'after';
    setDropIndicator({ taskId: targetId, position });
  };

  const handleDropRow = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = dragTaskId || e.dataTransfer.getData('text/plain');
    if (sourceId && dropIndicator && sourceId !== targetId) {
      const ok = moveTask(sourceId, targetId, dropIndicator.position);
      if (!ok) {
        pushToast('子孫タスクの中へは移動できません', 'warning');
      }
    }
    setDragTaskId(null);
    setDropIndicator(null);
  };

  return (
    <Flex direction="column" h="full" bg="bg" userSelect="none">
      {/* Sticky Column Header (52px to match Timeline 2-tier header) */}
      <Flex
        h="52px"
        flexShrink={0}
        borderBottomWidth="1px"
        borderColor="border"
        bg="bg.subtle"
      >
        <Box ref={headerScrollRef} flex="1" minW="0" h="full" overflow="hidden">
          <Flex
            h="full"
            minW="full"
            w="max-content"
            align="center"
            fontSize="11px"
            fontWeight="semibold"
            color="fg.muted"
          >
            {!compactMobileSplit && (
              <Center w="6" flexShrink={0}>
                <Tooltip content={anyExpanded ? 'すべて折りたたむ' : 'すべて展開'}>
                  <IconButton
                    size="xs"
                    variant="ghost"
                    minW="5"
                    h="5"
                    aria-label="折りたたみ切替"
                    onClick={() => setAllCollapsed(anyExpanded)}
                    icon={anyExpanded ? <ChevronsDownUp size={13} /> : <ChevronsUpDown size={13} />}
                  />
                </Tooltip>
              </Center>
            )}
            {!compactMobileSplit && isColVisible('wbs') && (
              <Box
                position="relative"
                w={`${getColWidth('wbs')}px`}
                flexShrink={0}
                h="full"
                display="flex"
                alignItems="center"
                justifyContent="center"
                px="1"
              >
                WBS
                <ColumnResizeHandle
                  onPointerDown={(e) => handleStartColumnResize(e, 'wbs', getColWidth('wbs'))}
                />
              </Box>
            )}
            <Box
              position="relative"
              flex="1"
              minW={compactMobileSplit ? '120px' : `${getColWidth('title')}px`}
              h="full"
              display="flex"
              alignItems="center"
              px="2"
            >
              <Text truncated>タスク名</Text>
              {!compactMobileSplit && (
                <ColumnResizeHandle
                  onPointerDown={(e) => handleStartColumnResize(e, 'title', getColWidth('title'))}
                />
              )}
            </Box>
            {!compactMobileSplit && isColVisible('assignee') && (
              <Box
                position="relative"
                w={`${getColWidth('assignee')}px`}
                flexShrink={0}
                h="full"
                px="1.5"
                display={{ base: 'none', sm: 'flex' }}
                alignItems="center"
              >
                <Text truncated>担当</Text>
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(e, 'assignee', getColWidth('assignee'))
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('startDate') && (
              <Box
                position="relative"
                w={`${getColWidth('startDate')}px`}
                flexShrink={0}
                h="full"
                px="1"
                display={{ base: 'none', md: 'flex' }}
                alignItems="center"
                justifyContent="center"
              >
                開始
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(e, 'startDate', getColWidth('startDate'))
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('endDate') && (
              <Box
                position="relative"
                w={`${getColWidth('endDate')}px`}
                flexShrink={0}
                h="full"
                px="1"
                display={{ base: 'none', md: 'flex' }}
                alignItems="center"
                justifyContent="center"
              >
                終了
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(e, 'endDate', getColWidth('endDate'))
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('duration') && (
              <Box
                position="relative"
                w={`${getColWidth('duration')}px`}
                flexShrink={0}
                h="full"
                px="1"
                display={{ base: 'none', lg: 'flex' }}
                alignItems="center"
                justifyContent="flex-end"
              >
                営業日
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(e, 'duration', getColWidth('duration'))
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('variance') && (
              <Box
                position="relative"
                w={`${getColWidth('variance')}px`}
                flexShrink={0}
                h="full"
                px="1"
                display={{ base: 'none', xl: 'flex' }}
                alignItems="center"
                justifyContent="flex-end"
              >
                予実差
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(e, 'variance', getColWidth('variance'))
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('actualStartDate') && (
              <Box
                position="relative"
                w={`${getColWidth('actualStartDate')}px`}
                flexShrink={0}
                h="full"
                px="1"
                display={{ base: 'none', md: 'flex' }}
                alignItems="center"
                justifyContent="center"
              >
                実績開始
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(
                      e,
                      'actualStartDate',
                      getColWidth('actualStartDate')
                    )
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('actualEndDate') && (
              <Box
                position="relative"
                w={`${getColWidth('actualEndDate')}px`}
                flexShrink={0}
                h="full"
                px="1"
                display={{ base: 'none', md: 'flex' }}
                alignItems="center"
                justifyContent="center"
              >
                実績終了
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(e, 'actualEndDate', getColWidth('actualEndDate'))
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('float') && (
              <Box
                position="relative"
                w={`${getColWidth('float')}px`}
                flexShrink={0}
                h="full"
                px="1"
                display={{ base: 'none', lg: 'flex' }}
                alignItems="center"
                justifyContent="flex-end"
                title="トータルフロート / フリーフロート（営業日）"
              >
                TF/FF
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(e, 'float', getColWidth('float'))
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('estimatedHours') && (
              <Box
                position="relative"
                w={`${getColWidth('estimatedHours')}px`}
                flexShrink={0}
                h="full"
                px="1"
                display={{ base: 'none', lg: 'flex' }}
                alignItems="center"
                justifyContent="flex-end"
              >
                工数(h)
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(
                      e,
                      'estimatedHours',
                      getColWidth('estimatedHours')
                    )
                  }
                />
              </Box>
            )}
            {!compactMobileSplit && isColVisible('progress') && (
              <Box
                position="relative"
                w={`${getColWidth('progress')}px`}
                flexShrink={0}
                h="full"
                px="2"
                display="flex"
                alignItems="center"
                justifyContent="flex-end"
              >
                進捗
                <ColumnResizeHandle
                  onPointerDown={(e) =>
                    handleStartColumnResize(e, 'progress', getColWidth('progress'))
                  }
                />
              </Box>
            )}
            {!compactMobileSplit &&
              visibleCustomFields.map((def) => {
                const cfColKey = `cf:${def.id}`;
                const cfW = getColWidth(cfColKey, def.columnWidth ?? 96);
                return (
                  <Box
                    key={def.id}
                    position="relative"
                    w={`${cfW}px`}
                    flexShrink={0}
                    h="full"
                    px="1.5"
                    display={{ base: 'none', md: 'flex' }}
                    alignItems="center"
                    borderLeftWidth="1px"
                    borderColor="border.subtle"
                    title={def.name}
                  >
                    <Text truncated>{def.name}</Text>
                    <ColumnResizeHandle
                      onPointerDown={(e) => handleStartColumnResize(e, cfColKey, cfW)}
                    />
                  </Box>
                );
              })}
          </Flex>
        </Box>

        {/* Column Visibility Customization Button */}
        {!compactMobileSplit && (
          <Center
            w="7"
            flexShrink={0}
            borderLeftWidth="1px"
            borderColor="border.subtle"
            display={{ base: 'none', sm: 'flex' }}
          >
            <Popover.Root>
              <Popover.Trigger>
                <IconButton
                  size="xs"
                  variant="ghost"
                  minW="6"
                  h="6"
                  aria-label="表示列をカスタマイズ"
                  title="表示列をカスタマイズ"
                  icon={<Columns3 size={13} />}
                />
              </Popover.Trigger>
              <Popover.Content w="220px" zIndex={60}>
                <Popover.Body p="2.5">
                  <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1.5">
                    表示列のカスタマイズ
                  </Text>
                  <VStack gap="1" align="stretch">
                    {TOGGLEABLE_COLUMNS.map((col) => (
                      <Checkbox
                        key={col.key}
                        size="sm"
                        checked={isColVisible(col.key)}
                        onChange={() => toggleColumnVisibility(col.key)}
                      >
                        <Text fontSize="xs">{col.label}</Text>
                      </Checkbox>
                    ))}
                  </VStack>
                  {allCustomFields.length > 0 && (
                    <VStack
                      gap="1"
                      align="stretch"
                      mt="2"
                      pt="2"
                      borderTopWidth="1px"
                      borderColor="border.subtle"
                    >
                      <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
                        カスタム項目列
                      </Text>
                      {allCustomFields.map((def) => (
                        <Checkbox
                          key={def.id}
                          size="sm"
                          checked={def.visibleInTable}
                          onChange={() =>
                            updateCustomFieldDef(def.id, {
                              visibleInTable: !def.visibleInTable,
                            })
                          }
                        >
                          <Text fontSize="xs" truncated>
                            {def.name}
                          </Text>
                        </Checkbox>
                      ))}
                    </VStack>
                  )}
                </Popover.Body>
              </Popover.Content>
            </Popover.Root>
          </Center>
        )}
      </Flex>

      {/* Scrollable Body */}
      <Box
        ref={scrollContainerRef}
        onScroll={handleBodyScroll}
        flex="1"
        overflowY="auto"
        overflowX="auto"
        position="relative"
      >
        <Box minW="full" w="max-content">
        <Box h={`${topSpacer}px`} />

        {visibleSlice.map((row) => {
          if (row.rowKind === 'group') {
            return (
              <Flex
                key={`group-${row.groupKey}`}
                h={`${rowHeight}px`}
                minW="full"
                align="center"
                px="2.5"
                gap="2"
                borderBottomWidth="1px"
                borderColor="border"
                bg="bg.subtle"
                fontSize="xs"
                fontWeight="semibold"
              >
                <Box
                  w="2.5"
                  h="2.5"
                  rounded="full"
                  flexShrink={0}
                  style={{ backgroundColor: row.color ?? '#64748b' }}
                />
                <Box color="fg.muted" flexShrink={0}>
                  <FolderKanban size={13} />
                </Box>
                <Text truncated color="fg">
                  {row.label}
                </Text>
                <Badge size="sm" variant="subtle" colorScheme="gray" flexShrink={0}>
                  {row.taskCount}件
                </Badge>
                <Box flex="1" />
                {!compactMobileSplit && (
                  <Text fontSize="11px" fontFamily="mono" color="fg.muted" flexShrink={0}>
                    進捗 {row.progress}%
                  </Text>
                )}
              </Flex>
            );
          }

          const { task } = row;
          const isSelected = selectedTaskIds.includes(task.id);
          const isSummary = row.effectiveType === 'summary';
          const isMilestone = row.effectiveType === 'milestone';
          const isDropTarget = dropIndicator?.taskId === task.id;
          const dropPos = isDropTarget ? dropIndicator?.position : null;

          const isCellFocused = (col: WbsColumnKey) =>
            focusedCell?.taskId === task.id && focusedCell?.column === col;
          const isCellEditing = (col: WbsColumnKey) =>
            editingCell?.taskId === task.id && editingCell?.column === col;

          return (
            <Flex
              key={task.id}
              draggable={!compactMobileSplit && !isGrouped}
              onDragStart={(e) => handleDragStart(e, task.id)}
              onDragOver={(e) => handleDragOverRow(e, task.id)}
              onDragLeave={() => {
                if (dropIndicator?.taskId === task.id) setDropIndicator(null);
              }}
              onDrop={(e) => handleDropRow(e, task.id)}
              onDragEnd={() => {
                setDragTaskId(null);
                setDropIndicator(null);
              }}
              h={`${rowHeight}px`}
              minW="full"
              position="relative"
              align="center"
              borderBottomWidth="1px"
              borderColor="border.subtle"
              fontSize="xs"
              bg={
                dropPos === 'inside'
                  ? 'indigo.subtle'
                  : isSelected
                    ? 'indigo.subtle'
                    : undefined
              }
              _hover={{ bg: isSelected ? 'indigo.subtle' : 'bg.subtle' }}
              opacity={row.isAncestorOnly ? 0.55 : 1}
              boxShadow={dropPos === 'inside' ? 'inset 0 0 0 2px #6366f1' : undefined}
              css={{
                '&:hover .row-quick-actions': { opacity: 1 },
              }}
            >
              {/* Drop indicator lines */}
              {dropPos === 'before' && (
                <Box
                  position="absolute"
                  left="0"
                  right="0"
                  top="0"
                  h="2px"
                  bg="indigo.500"
                  zIndex={20}
                  pointerEvents="none"
                />
              )}
              {dropPos === 'after' && (
                <Box
                  position="absolute"
                  left="0"
                  right="0"
                  bottom="0"
                  h="2px"
                  bg="indigo.500"
                  zIndex={20}
                  pointerEvents="none"
                />
              )}

              {/* Drag Handle */}
              {!compactMobileSplit && (
                <Center
                  w="6"
                  flexShrink={0}
                  h="full"
                  color="fg.subtle"
                  cursor="grab"
                  _active={{ cursor: 'grabbing' }}
                  title="ドラッグして並び替え・階層移動"
                >
                  <GripVertical size={13} />
                </Center>
              )}

              {/* WBS Number */}
              {!compactMobileSplit && isColVisible('wbs') && (
                <Box
                  w={`${getColWidth('wbs')}px`}
                  flexShrink={0}
                  px="1"
                  textAlign="center"
                  fontFamily="mono"
                  fontSize="11px"
                  color="fg.muted"
                  truncated
                  onClick={(e) => handleRowClick(e, task.id, 'wbs')}
                >
                  {row.wbsNumber}
                </Box>
              )}

              {/* Title Cell */}
              <Flex
                flex="1"
                minW={compactMobileSplit ? '120px' : `${getColWidth('title')}px`}
                h="full"
                align="center"
                gap="1"
                pr="1"
                overflow="hidden"
                onClick={(e) => handleRowClick(e, task.id, 'title')}
                onDoubleClick={() => setEditingCell({ taskId: task.id, column: 'title' })}
                boxShadow={isCellFocused('title') ? 'inset 0 0 0 2px #6366f1' : undefined}
                rounded="sm"
                style={{
                  paddingLeft: `${(compactMobileSplit ? 4 : 6) + row.depth * (compactMobileSplit ? 10 : 16)}px`,
                }}
              >
                {row.hasChildren ? (
                  <IconButton
                    size="xs"
                    variant="ghost"
                    minW="4"
                    w="4"
                    h="4"
                    p="0"
                    flexShrink={0}
                    aria-label="展開・折りたたみ"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCollapse(task.id);
                    }}
                    icon={task.collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  />
                ) : (
                  <Center w="4" flexShrink={0}>
                    {isMilestone ? (
                      <Diamond size={12} color="#f59e0b" fill="rgba(245, 158, 11, 0.28)" />
                    ) : (
                      <Box
                        w="2"
                        h="2"
                        rounded="full"
                        flexShrink={0}
                        style={{
                          backgroundColor: row.resolvedColor,
                        }}
                      />
                    )}
                  </Center>
                )}

                {isCellEditing('title') ? (
                  <InlineTextInput
                    initialValue={task.title}
                    onCommit={(val, dir) => {
                      const trimmed = val.trim();
                      if (trimmed && trimmed !== task.title) {
                        updateTask(task.id, { title: trimmed });
                      }
                      finishEditAndMove(task.id, 'title', dir);
                    }}
                    onCancel={() => setEditingCell(null)}
                  />
                ) : (
                  <Text
                    truncated
                    flex="1"
                    fontWeight={isSummary ? 'semibold' : 'normal'}
                    color={isSummary ? 'fg' : 'fg.emphasized'}
                    title={task.title}
                  >
                    {task.title}
                  </Text>
                )}

                {row.constraintViolated && (
                  <Box
                    flexShrink={0}
                    color="amber.500"
                    title={row.constraintMessage ?? 'スケジュール制約違反'}
                  >
                    <AlertTriangle size={12} />
                  </Box>
                )}

                {task.pinned && (
                  <Box flexShrink={0} color="fg.muted" title="日程固定（自動連動対象外）">
                    <Pin size={11} />
                  </Box>
                )}

                {showCriticalPath && row.isCritical && (
                  <Box flexShrink={0} color="fg.error" aria-label="クリティカルパス">
                    <Flame size={12} />
                  </Box>
                )}

                {/* Quick Actions */}
                <HStack
                  className="row-quick-actions"
                  gap="0.5"
                  flexShrink={0}
                  opacity={isSelected ? 1 : 0}
                  transition="opacity 0.15s"
                >
                  {!compactMobileSplit && (
                    <Tooltip content="子タスクを追加">
                      <IconButton
                        size="xs"
                        variant="ghost"
                        minW="5"
                        w="5"
                        h="5"
                        p="0"
                        aria-label="子タスクを追加"
                        icon={<Plus size={12} />}
                        onClick={(e) => {
                          e.stopPropagation();
                          const child = addTask({ parentId: task.id });
                          if (child) {
                            selectTask(child.id, 'replace');
                            setFocusedCell({ taskId: child.id, column: 'title' });
                            setEditingCell({ taskId: child.id, column: 'title' });
                          }
                        }}
                      />
                    </Tooltip>
                  )}
                  <Tooltip content="詳細パネルを開く">
                    <IconButton
                      size="xs"
                      variant="ghost"
                      minW="5"
                      w="5"
                      h="5"
                      p="0"
                      aria-label="詳細パネルを開く"
                      icon={<PanelRightOpen size={12} />}
                      onClick={(e) => {
                        e.stopPropagation();
                        openInspector(task.id);
                      }}
                    />
                  </Tooltip>
                </HStack>
              </Flex>

              {/* Assignee Cell with Yamada UI Popover */}
              {!compactMobileSplit && isColVisible('assignee') && (
                <Box
                  w={`${getColWidth('assignee')}px`}
                  flexShrink={0}
                  h="full"
                  px="1.5"
                  display={{ base: 'none', sm: 'flex' }}
                  alignItems="center"
                  boxShadow={isCellFocused('assignee') ? 'inset 0 0 0 2px #6366f1' : undefined}
                  rounded="sm"
                  onClick={(e) => handleRowClick(e, task.id, 'assignee')}
                >
                  <Popover.Root>
                    <Popover.Trigger>
                      <Flex
                        w="full"
                        h="full"
                        align="center"
                        cursor="pointer"
                        overflow="hidden"
                      >
                        {task.assigneeIds.length === 0 ? (
                          <Text color="fg.subtle" fontSize="11px">
                            —
                          </Text>
                        ) : (
                          <HStack gap="0" overflow="hidden">
                            {task.assigneeIds.slice(0, 3).map((mId, idx) => {
                              const m = memberMap.get(mId);
                              if (!m) return null;
                              return (
                                <Center
                                  key={m.id}
                                  title={m.name}
                                  w="5"
                                  h="5"
                                  rounded="full"
                                  fontSize="10px"
                                  fontWeight="bold"
                                  color="white"
                                  flexShrink={0}
                                  ml={idx > 0 ? '-1' : '0'}
                                  borderWidth="1px"
                                  borderColor="bg"
                                  style={{ backgroundColor: m.color }}
                                >
                                  {m.name.slice(0, 1)}
                                </Center>
                              );
                            })}
                            {task.assigneeIds.length === 1 && (
                              <Text pl="1.5" truncated fontSize="11px" color="fg.emphasized">
                                {memberMap.get(task.assigneeIds[0])?.name.split(' ')[0]}
                              </Text>
                            )}
                          </HStack>
                        )}
                      </Flex>
                    </Popover.Trigger>
                    <Popover.Content w="220px" zIndex={60} onClick={(e) => e.stopPropagation()}>
                      <Popover.Body p="2.5">
                        <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1.5">
                          担当者を選択
                        </Text>
                        <VStack maxH="160px" overflowY="auto" gap="1" align="stretch">
                          {members.map((m) => {
                            const checked = task.assigneeIds.includes(m.id);
                            return (
                              <Checkbox
                                key={m.id}
                                size="sm"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? task.assigneeIds.filter((id) => id !== m.id)
                                    : [...task.assigneeIds, m.id];
                                  updateTask(task.id, { assigneeIds: next });
                                }}
                              >
                                <HStack gap="1.5">
                                  <Box
                                    w="2.5"
                                    h="2.5"
                                    rounded="full"
                                    flexShrink={0}
                                    style={{ backgroundColor: m.color }}
                                  />
                                  <Text fontSize="xs" truncated>
                                    {m.name}
                                  </Text>
                                </HStack>
                              </Checkbox>
                            );
                          })}
                        </VStack>
                        <Box
                          as="form"
                          mt="2"
                          pt="2"
                          borderTopWidth="1px"
                          borderColor="border.subtle"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const created = addMember(newMemberName);
                            if (created) {
                              updateTask(task.id, {
                                assigneeIds: [...task.assigneeIds, created.id],
                              });
                              setNewMemberName('');
                            }
                          }}
                        >
                          <HStack gap="1">
                            <Input
                              size="xs"
                              flex="1"
                              minW="0"
                              enterKeyHint="done"
                              fontSize={{ base: 'md', sm: 'xs' }}
                              value={newMemberName}
                              onChange={(e) => setNewMemberName(e.target.value)}
                              onKeyDown={(e) => e.stopPropagation()}
                              placeholder="新規メンバー..."
                            />
                            <IconButton
                              type="submit"
                              size="xs"
                              colorScheme="indigo"
                              variant="solid"
                              flexShrink={0}
                              aria-label="メンバーを追加"
                              icon={<UserPlus size={13} />}
                            />
                          </HStack>
                        </Box>
                      </Popover.Body>
                    </Popover.Content>
                  </Popover.Root>
                </Box>
              )}

              {/* Start Date Cell */}
              {!compactMobileSplit && isColVisible('startDate') && (
                <Center
                  w={`${getColWidth('startDate')}px`}
                  flexShrink={0}
                  h="full"
                  px="1"
                  display={{ base: 'none', md: 'flex' }}
                  fontFamily="mono"
                  fontSize="11px"
                  color={isSummary ? 'fg.subtle' : 'fg.emphasized'}
                  fontStyle={isSummary ? 'italic' : 'normal'}
                  cursor={isSummary ? 'default' : 'pointer'}
                  boxShadow={isCellFocused('startDate') ? 'inset 0 0 0 2px #6366f1' : undefined}
                  rounded="sm"
                  title={isSummary ? '子タスクから自動集計' : row.startDate}
                  onClick={(e) => {
                    handleRowClick(e, task.id, 'startDate');
                    if (!isSummary) setEditingCell({ taskId: task.id, column: 'startDate' });
                  }}
                >
                  {!isSummary && isCellEditing('startDate') ? (
                    <InlineDateInput
                      initialValue={row.startDate}
                      onCommit={(val, dir) => {
                        if (val && val !== task.startDate) {
                          updateTask(task.id, { startDate: val });
                        }
                        finishEditAndMove(task.id, 'startDate', dir);
                      }}
                      onCancel={() => setEditingCell(null)}
                    />
                  ) : (
                    formatShortDate(row.startDate)
                  )}
                </Center>
              )}

              {/* End Date Cell */}
              {!compactMobileSplit && isColVisible('endDate') && (
                <Center
                  w={`${getColWidth('endDate')}px`}
                  flexShrink={0}
                  h="full"
                  px="1"
                  display={{ base: 'none', md: 'flex' }}
                  fontFamily="mono"
                  fontSize="11px"
                  color={isSummary || isMilestone ? 'fg.subtle' : 'fg.emphasized'}
                  fontStyle={isSummary || isMilestone ? 'italic' : 'normal'}
                  cursor={isSummary || isMilestone ? 'default' : 'pointer'}
                  boxShadow={isCellFocused('endDate') ? 'inset 0 0 0 2px #6366f1' : undefined}
                  rounded="sm"
                  title={
                    isSummary
                      ? '子タスクから自動集計'
                      : isMilestone
                        ? 'マイルストーン（開始日と同一）'
                        : row.endDate
                  }
                  onClick={(e) => {
                    handleRowClick(e, task.id, 'endDate');
                    if (!isSummary && !isMilestone) {
                      setEditingCell({ taskId: task.id, column: 'endDate' });
                    }
                  }}
                >
                  {!isSummary && !isMilestone && isCellEditing('endDate') ? (
                    <InlineDateInput
                      initialValue={row.endDate}
                      onCommit={(val, dir) => {
                        if (val && val !== task.endDate) {
                          updateTask(task.id, { endDate: val });
                        }
                        finishEditAndMove(task.id, 'endDate', dir);
                      }}
                      onCancel={() => setEditingCell(null)}
                    />
                  ) : (
                    formatShortDate(row.endDate)
                  )}
                </Center>
              )}

              {/* Working Days Cell */}
              {!compactMobileSplit && isColVisible('duration') && (
                <Box
                  w={`${getColWidth('duration')}px`}
                  flexShrink={0}
                  px="1.5"
                  textAlign="right"
                  fontFamily="mono"
                  fontSize="11px"
                  color="fg.muted"
                  display={{ base: 'none', lg: 'block' }}
                  title={`営業日: ${row.workingDays}日 / 暦日: ${row.durationDays}日`}
                  onClick={(e) => handleRowClick(e, task.id, 'duration')}
                >
                  {isMilestone ? '0日' : `${row.workingDays}日`}
                </Box>
              )}

              {/* Variance Cell (予実差 Δ) */}
              {!compactMobileSplit && isColVisible('variance') && (
                <Box
                  w={`${getColWidth('variance')}px`}
                  flexShrink={0}
                  px="1"
                  textAlign="right"
                  fontFamily="mono"
                  fontSize="11px"
                  fontWeight={row.endVarianceDays && row.endVarianceDays !== 0 ? 'semibold' : 'normal'}
                  color={
                    row.endVarianceDays !== null && row.endVarianceDays > 0
                      ? 'fg.error'
                      : row.endVarianceDays !== null && row.endVarianceDays < 0
                        ? 'fg.success'
                        : 'fg.subtle'
                  }
                  display={{ base: 'none', xl: 'block' }}
                  title={
                    task.baselineEndDate
                      ? `計画終了: ${task.baselineEndDate} / 差異: ${formatVarianceDays(row.endVarianceDays)}`
                      : 'ベースライン未記録'
                  }
                  onClick={(e) => handleRowClick(e, task.id, 'variance')}
                >
                  {formatVarianceDays(row.endVarianceDays)}
                </Box>
              )}

              {/* Actual Start Date Cell */}
              {!compactMobileSplit && isColVisible('actualStartDate') && (
                <Center
                  w={`${getColWidth('actualStartDate')}px`}
                  flexShrink={0}
                  h="full"
                  px="1"
                  display={{ base: 'none', md: 'flex' }}
                  fontFamily="mono"
                  fontSize="11px"
                  color={task.actualStartDate ? 'fg.emphasized' : 'fg.subtle'}
                  cursor={isSummary ? 'default' : 'pointer'}
                  boxShadow={
                    isCellFocused('actualStartDate') ? 'inset 0 0 0 2px #6366f1' : undefined
                  }
                  rounded="sm"
                  title={task.actualStartDate ?? '実績開始日（未設定）'}
                  onClick={(e) => {
                    handleRowClick(e, task.id, 'actualStartDate');
                    if (!isSummary) {
                      setEditingCell({ taskId: task.id, column: 'actualStartDate' });
                    }
                  }}
                >
                  {!isSummary && isCellEditing('actualStartDate') ? (
                    <InlineDateInput
                      initialValue={task.actualStartDate ?? ''}
                      onCommit={(val, dir) => {
                        updateTask(task.id, { actualStartDate: val || undefined });
                        finishEditAndMove(task.id, 'actualStartDate', dir);
                      }}
                      onCancel={() => setEditingCell(null)}
                    />
                  ) : task.actualStartDate ? (
                    formatShortDate(task.actualStartDate)
                  ) : (
                    '—'
                  )}
                </Center>
              )}

              {/* Actual End Date Cell */}
              {!compactMobileSplit && isColVisible('actualEndDate') && (
                <Center
                  w={`${getColWidth('actualEndDate')}px`}
                  flexShrink={0}
                  h="full"
                  px="1"
                  display={{ base: 'none', md: 'flex' }}
                  fontFamily="mono"
                  fontSize="11px"
                  color={task.actualEndDate ? 'fg.emphasized' : 'fg.subtle'}
                  cursor={isSummary ? 'default' : 'pointer'}
                  boxShadow={
                    isCellFocused('actualEndDate') ? 'inset 0 0 0 2px #6366f1' : undefined
                  }
                  rounded="sm"
                  title={task.actualEndDate ?? '実績終了日（未設定）'}
                  onClick={(e) => {
                    handleRowClick(e, task.id, 'actualEndDate');
                    if (!isSummary) {
                      setEditingCell({ taskId: task.id, column: 'actualEndDate' });
                    }
                  }}
                >
                  {!isSummary && isCellEditing('actualEndDate') ? (
                    <InlineDateInput
                      initialValue={task.actualEndDate ?? ''}
                      onCommit={(val, dir) => {
                        updateTask(task.id, { actualEndDate: val || undefined });
                        finishEditAndMove(task.id, 'actualEndDate', dir);
                      }}
                      onCancel={() => setEditingCell(null)}
                    />
                  ) : task.actualEndDate ? (
                    formatShortDate(task.actualEndDate)
                  ) : (
                    '—'
                  )}
                </Center>
              )}

              {/* Float Cell (TF / FF) */}
              {!compactMobileSplit && isColVisible('float') && (
                <Box
                  w={`${getColWidth('float')}px`}
                  flexShrink={0}
                  px="1"
                  textAlign="right"
                  fontFamily="mono"
                  fontSize="11px"
                  color={
                    row.totalFloatDays !== null && row.totalFloatDays <= 0
                      ? 'fg.error'
                      : 'fg.muted'
                  }
                  display={{ base: 'none', lg: 'block' }}
                  title={
                    row.totalFloatDays !== null
                      ? `Total Float: ${row.totalFloatDays}営業日 / Free Float: ${row.freeFloatDays ?? 0}営業日`
                      : 'サマリー行'
                  }
                  onClick={(e) => handleRowClick(e, task.id, 'float')}
                >
                  {row.totalFloatDays !== null
                    ? `${row.totalFloatDays}/${row.freeFloatDays ?? 0}`
                    : '—'}
                </Box>
              )}

              {/* Estimated Hours Cell */}
              {!compactMobileSplit && isColVisible('estimatedHours') && (
                <Flex
                  w={`${getColWidth('estimatedHours')}px`}
                  flexShrink={0}
                  h="full"
                  px="1.5"
                  align="center"
                  justify="flex-end"
                  fontFamily="mono"
                  fontSize="11px"
                  color={task.estimatedHours !== undefined ? 'fg.emphasized' : 'fg.subtle'}
                  display={{ base: 'none', lg: 'flex' }}
                  cursor={isSummary || isMilestone ? 'default' : 'pointer'}
                  boxShadow={
                    isCellFocused('estimatedHours') ? 'inset 0 0 0 2px #6366f1' : undefined
                  }
                  rounded="sm"
                  onClick={(e) => {
                    handleRowClick(e, task.id, 'estimatedHours');
                    if (!isSummary && !isMilestone) {
                      setEditingCell({ taskId: task.id, column: 'estimatedHours' });
                    }
                  }}
                >
                  {!isSummary && !isMilestone && isCellEditing('estimatedHours') ? (
                    <InlineNumberInput
                      initialValue={task.estimatedHours ?? 0}
                      min={0}
                      max={10000}
                      onCommit={(val, dir) => {
                        updateTask(task.id, { estimatedHours: val > 0 ? val : undefined });
                        finishEditAndMove(task.id, 'estimatedHours', dir);
                      }}
                      onCancel={() => setEditingCell(null)}
                    />
                  ) : task.estimatedHours !== undefined ? (
                    `${task.estimatedHours}h`
                  ) : (
                    '—'
                  )}
                </Flex>
              )}

              {/* Progress Cell */}
              {!compactMobileSplit && isColVisible('progress') && (
                <Flex
                  w={`${getColWidth('progress')}px`}
                  flexShrink={0}
                  h="full"
                  px="2"
                  direction="column"
                  justify="center"
                  opacity={isSummary ? 0.85 : 1}
                  cursor={isSummary ? 'default' : 'pointer'}
                  boxShadow={isCellFocused('progress') ? 'inset 0 0 0 2px #6366f1' : undefined}
                  rounded="sm"
                  title={isSummary ? '子タスクの期間加重平均' : 'クリックして進捗率(%)を編集'}
                  onClick={(e) => {
                    handleRowClick(e, task.id, 'progress');
                    if (!isSummary) setEditingCell({ taskId: task.id, column: 'progress' });
                  }}
                >
                  {!isSummary && isCellEditing('progress') ? (
                    <InlineNumberInput
                      initialValue={row.progress}
                      onCommit={(val, dir) => {
                        updateTask(task.id, { progress: val });
                        finishEditAndMove(task.id, 'progress', dir);
                      }}
                      onCancel={() => setEditingCell(null)}
                    />
                  ) : (
                    <>
                      <Text
                        fontSize="11px"
                        fontFamily="mono"
                        textAlign="right"
                        color="fg.emphasized"
                        lineHeight="1"
                        mb="1"
                      >
                        {row.progress}%
                      </Text>
                      <Progress
                        size="xs"
                        shape="circle"
                        value={row.progress}
                        rangeColor={row.progress >= 100 ? '#10b981' : row.resolvedColor}
                      />
                    </>
                  )}
                </Flex>
              )}

              {/* Dynamic Custom Field Columns */}
              {!compactMobileSplit &&
                visibleCustomFields.map((def) => {
                  const colKey: WbsColumnKey = `cf:${def.id}`;
                  return (
                    <CustomFieldCell
                      key={def.id}
                      def={def}
                      value={task.customFields?.[def.id]}
                      width={getColWidth(colKey, def.columnWidth ?? 96)}
                      isFocused={isCellFocused(colKey)}
                      isEditing={isCellEditing(colKey)}
                      onSelect={(e) => handleRowClick(e, task.id, colKey)}
                      onStartEdit={() => setEditingCell({ taskId: task.id, column: colKey })}
                      onChange={(nextVal) => updateTaskCustomField(task.id, def.id, nextVal)}
                      onEndEdit={(dir) => finishEditAndMove(task.id, colKey, dir)}
                    />
                  );
                })}

              {/* Spacer aligning with header column-toggle button */}
              {!compactMobileSplit && (
                <Box w="7" flexShrink={0} display={{ base: 'none', sm: 'block' }} />
              )}
            </Flex>
          );
        })}

        <Box h={`${bottomSpacer}px`} />

        {/* Spreadsheet-like Quick Add Row */}
        <Flex
          as="form"
          onSubmit={handleQuickCreate}
          h={`${rowHeight}px`}
          minW="full"
          align="center"
          px={{ base: '2', sm: '3' }}
          gap={{ base: '1.5', sm: '2' }}
          borderBottomWidth="1px"
          borderColor="border.subtle"
          bg="bg.subtle"
        >
          <Box color="fg.subtle" flexShrink={0}>
            <Plus size={14} />
          </Box>
          <Input
            variant="plain"
            size="xs"
            flex="1"
            minW="0"
            px="0"
            enterKeyHint="done"
            fontSize={{ base: 'md', sm: 'xs' }}
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={
              compactMobileSplit ? 'タスクを追加...' : '新しいタスク名を入力して Enter...'
            }
          />
          {quickTitle.trim() && (
            <Button
              type="submit"
              size="xs"
              colorScheme="indigo"
              variant="solid"
              flexShrink={0}
              h="6"
              px="2"
            >
              追加
            </Button>
          )}
        </Flex>

        {/* Bottom padding matching timeline */}
        <Box h="24" />
        </Box>
      </Box>
    </Flex>
  );
};

/* --- Column Resize Handle --- */

const ColumnResizeHandle: React.FC<{
  onPointerDown: (e: React.PointerEvent) => void;
}> = ({ onPointerDown }) => (
  <Box
    position="absolute"
    right="-3px"
    top="0"
    bottom="0"
    w="6px"
    cursor="col-resize"
    zIndex={10}
    _hover={{ bg: 'indigo.400' }}
    transition="background-color 0.15s"
    title="ドラッグして列幅を調整"
    onPointerDown={onPointerDown}
  />
);

/* --- Inline Editor Helpers --- */

const InlineTextInput: React.FC<{
  initialValue: string;
  onCommit: (val: string, moveDir?: MoveDirection) => void;
  onCancel: () => void;
}> = ({ initialValue, onCommit, onCancel }) => {
  const [val, setVal] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const committedRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commitOnce = (moveDir?: MoveDirection) => {
    if (committedRef.current) return;
    committedRef.current = true;
    onCommit(val, moveDir);
  };

  return (
    <Input
      ref={inputRef}
      size="xs"
      h="6"
      px="1.5"
      w="full"
      minW="0"
      enterKeyHint="done"
      fontSize={{ base: 'md', sm: 'xs' }}
      bg="bg"
      borderColor="indigo.500"
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => commitOnce()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          commitOnce(e.shiftKey ? 'up' : 'down');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          committedRef.current = true;
          onCancel();
        }
      }}
    />
  );
};

const InlineDateInput: React.FC<{
  initialValue: string;
  onCommit: (val: string, moveDir?: MoveDirection) => void;
  onCancel: () => void;
}> = ({ initialValue, onCommit, onCancel }) => {
  const [val, setVal] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const committedRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const commitOnce = (moveDir?: MoveDirection) => {
    if (committedRef.current) return;
    committedRef.current = true;
    onCommit(val, moveDir);
  };

  return (
    <Input
      ref={inputRef}
      type="date"
      size="xs"
      h="6"
      px="0.5"
      w="full"
      fontSize="10px"
      bg="bg"
      borderColor="indigo.500"
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => commitOnce()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          commitOnce(e.shiftKey ? 'up' : 'down');
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          committedRef.current = true;
          onCancel();
        }
      }}
    />
  );
};

const InlineNumberInput: React.FC<{
  initialValue: number;
  onCommit: (val: number, moveDir?: MoveDirection) => void;
  onCancel: () => void;
  min?: number;
  max?: number;
}> = ({ initialValue, onCommit, onCancel, min = 0, max = 100 }) => {
  const [val, setVal] = useState(String(initialValue));
  const inputRef = useRef<HTMLInputElement>(null);
  const committedRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = (moveDir?: MoveDirection) => {
    if (committedRef.current) return;
    committedRef.current = true;
    const num = Number(val);
    if (!Number.isFinite(num)) {
      onCommit(initialValue, moveDir);
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(num * 100) / 100));
    onCommit(clamped, moveDir);
  };

  return (
    <Input
      ref={inputRef}
      type="number"
      inputMode="decimal"
      enterKeyHint="done"
      size="xs"
      h="6"
      px="1"
      w="full"
      minW="0"
      textAlign="right"
      fontFamily="mono"
      fontSize={{ base: 'md', sm: 'xs' }}
      bg="bg"
      borderColor="indigo.500"
      min={min}
      max={max}
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => submit()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          submit(e.shiftKey ? 'up' : 'down');
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          committedRef.current = true;
          onCancel();
        }
      }}
    />
  );
};

/* --- Dynamic Custom Field Cell --- */

const CustomFieldCell: React.FC<{
  def: CustomFieldDefinition;
  value: CustomFieldValue | undefined;
  width: number;
  isFocused: boolean;
  isEditing: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onStartEdit: () => void;
  onChange: (nextValue: CustomFieldValue) => void;
  onEndEdit: (dir?: MoveDirection) => void;
}> = ({
  def,
  value,
  width,
  isFocused,
  isEditing,
  onSelect,
  onStartEdit,
  onChange,
  onEndEdit,
}) => {
  const baseProps = {
    w: `${width}px`,
    flexShrink: 0,
    h: 'full',
    px: '1.5',
    display: { base: 'none', md: 'flex' } as const,
    alignItems: 'center',
    borderLeftWidth: '1px',
    borderColor: 'border.subtle',
    boxShadow: isFocused ? 'inset 0 0 0 2px #6366f1' : undefined,
    rounded: 'sm',
    overflow: 'hidden',
  };

  if (def.type === 'checkbox') {
    return (
      <Center {...baseProps} onClick={onSelect}>
        <Checkbox
          size="sm"
          checked={Boolean(value)}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onChange(e.target.checked)}
        />
      </Center>
    );
  }

  if (def.type === 'select' || def.type === 'multi_select') {
    const selectedIds =
      def.type === 'multi_select'
        ? Array.isArray(value)
          ? value
          : []
        : value
          ? [String(value)]
          : [];
    const selectedOpts = (def.options ?? []).filter((o) => selectedIds.includes(o.id));

    return (
      <Box {...baseProps} onClick={onSelect}>
        <Popover.Root>
          <Popover.Trigger>
            <Flex w="full" h="full" align="center" gap="1" cursor="pointer" overflow="hidden">
              {selectedOpts.length === 0 ? (
                <Text fontSize="11px" color="fg.subtle">
                  —
                </Text>
              ) : (
                selectedOpts.slice(0, 2).map((opt) => (
                  <Box
                    key={opt.id}
                    px="1.5"
                    py="0.5"
                    rounded="sm"
                    fontSize="10px"
                    fontWeight="medium"
                    color="white"
                    truncated
                    maxW="full"
                    style={{ backgroundColor: opt.color }}
                    title={opt.label}
                  >
                    {opt.label}
                  </Box>
                ))
              )}
              {selectedOpts.length > 2 && (
                <Text fontSize="10px" color="fg.muted" flexShrink={0}>
                  +{selectedOpts.length - 2}
                </Text>
              )}
            </Flex>
          </Popover.Trigger>
          <Popover.Content w="190px" zIndex={60} onClick={(e) => e.stopPropagation()}>
            <Popover.Body p="2">
              <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1.5">
                {def.name}
              </Text>
              <VStack gap="1" align="stretch" maxH="180px" overflowY="auto">
                {(def.options ?? []).map((opt) => {
                  const isChecked = selectedIds.includes(opt.id);
                  return (
                    <Flex
                      key={opt.id}
                      align="center"
                      gap="1.5"
                      px="1.5"
                      py="1"
                      rounded="sm"
                      cursor="pointer"
                      bg={isChecked ? 'indigo.subtle' : undefined}
                      _hover={{ bg: isChecked ? 'indigo.subtle' : 'bg.subtle' }}
                      onClick={() => {
                        if (def.type === 'select') {
                          onChange(isChecked ? null : opt.id);
                        } else {
                          const next = isChecked
                            ? selectedIds.filter((id) => id !== opt.id)
                            : [...selectedIds, opt.id];
                          onChange(next);
                        }
                      }}
                    >
                      <Box
                        w="2.5"
                        h="2.5"
                        rounded="full"
                        flexShrink={0}
                        style={{ backgroundColor: opt.color }}
                      />
                      <Text fontSize="xs" flex="1" truncated>
                        {opt.label}
                      </Text>
                      {isChecked && (
                        <Text fontSize="10px" color="indigo.500" fontWeight="bold">
                          ✓
                        </Text>
                      )}
                    </Flex>
                  );
                })}
              </VStack>
            </Popover.Body>
          </Popover.Content>
        </Popover.Root>
      </Box>
    );
  }

  return (
    <Flex
      {...baseProps}
      justify={def.type === 'number' ? 'flex-end' : 'flex-start'}
      cursor="pointer"
      onClick={(e) => {
        onSelect(e);
        onStartEdit();
      }}
    >
      {isEditing ? (
        def.type === 'date' ? (
          <InlineDateInput
            initialValue={typeof value === 'string' ? value : ''}
            onCommit={(val, dir) => {
              onChange(val || null);
              onEndEdit(dir);
            }}
            onCancel={() => onEndEdit()}
          />
        ) : def.type === 'number' ? (
          <InlineNumberInput
            initialValue={typeof value === 'number' ? value : 0}
            min={-9999999}
            max={9999999}
            onCommit={(val, dir) => {
              onChange(val);
              onEndEdit(dir);
            }}
            onCancel={() => onEndEdit()}
          />
        ) : (
          <InlineTextInput
            initialValue={typeof value === 'string' ? value : ''}
            onCommit={(val, dir) => {
              onChange(val.trim() || null);
              onEndEdit(dir);
            }}
            onCancel={() => onEndEdit()}
          />
        )
      ) : (
        <Text
          fontSize="11px"
          fontFamily={def.type === 'number' || def.type === 'date' ? 'mono' : undefined}
          color={value === undefined || value === null || value === '' ? 'fg.subtle' : 'fg.emphasized'}
          truncated
          title={formatCustomFieldValue(value, def)}
        >
          {def.type === 'date' && typeof value === 'string' && value
            ? formatShortDate(value)
            : formatCustomFieldValue(value, def)}
        </Text>
      )}
    </Flex>
  );
};
