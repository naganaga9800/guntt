import React, { useEffect, useRef, useState } from 'react';
import {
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
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Diamond,
  Flame,
  GripVertical,
  PanelRightOpen,
  Pin,
  Plus,
  UserPlus,
} from 'lucide-react';
import type { ComputedTaskRow, Member, WbsColumnKey } from '../../domain/types';
import { formatShortDate } from '../../domain/dateUtils';
import { formatVarianceDays } from '../../domain/variance';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

interface WbsTableProps {
  rows: ComputedTaskRow[];
  rowHeight: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  scrollTop: number;
  viewportHeight: number;
  compactMobileSplit?: boolean;
}

type DropPosition = 'before' | 'inside' | 'after';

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
  const pushToast = useUiStore((s) => s.pushToast);

  const [quickTitle, setQuickTitle] = useState('');
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    taskId: string;
    position: DropPosition;
  } | null>(null);
  const [newMemberName, setNewMemberName] = useState('');

  const members = currentProject?.members ?? [];
  const memberMap = new Map<string, Member>(members.map((m) => [m.id, m]));
  const orderedIds = rows.map((r) => r.task.id);
  const anyExpanded = rows.some((r) => r.hasChildren && !r.task.collapsed);

  // 仮想スクロール範囲
  const overscan = 8;
  const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil((viewportHeight || 700) / rowHeight) + overscan * 2;
  const endIdx = Math.min(rows.length, startIdx + visibleCount);
  const visibleSlice = rows.slice(startIdx, endIdx);
  const topSpacer = startIdx * rowHeight;
  const bottomSpacer = Math.max(0, (rows.length - endIdx) * rowHeight);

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
    const lastId = rows.length > 0 ? rows[rows.length - 1].task.id : null;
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
        align="center"
        borderBottomWidth="1px"
        borderColor="border"
        bg="bg.subtle"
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
        {!compactMobileSplit && (
          <Box w="11" flexShrink={0} px="1" textAlign="center">
            WBS
          </Box>
        )}
        <Box flex="1" minW="0" px="2" truncated>
          タスク名
        </Box>
        {!compactMobileSplit && (
          <Box w="20" flexShrink={0} px="1.5" display={{ base: 'none', sm: 'block' }}>
            担当
          </Box>
        )}
        {!compactMobileSplit && (
          <Box w="74px" flexShrink={0} px="1" textAlign="center" display={{ base: 'none', md: 'block' }}>
            開始
          </Box>
        )}
        {!compactMobileSplit && (
          <Box w="74px" flexShrink={0} px="1" textAlign="center" display={{ base: 'none', md: 'block' }}>
            終了
          </Box>
        )}
        {!compactMobileSplit && (
          <Box w="12" flexShrink={0} px="1" textAlign="right" display={{ base: 'none', lg: 'block' }}>
            営業日
          </Box>
        )}
        {!compactMobileSplit && (
          <Box w="12" flexShrink={0} px="1" textAlign="right" display={{ base: 'none', xl: 'block' }}>
            予実差
          </Box>
        )}
        {!compactMobileSplit && (
          <Box w="16" flexShrink={0} px="2" textAlign="right">
            進捗
          </Box>
        )}
      </Flex>

      {/* Scrollable Body */}
      <Box
        ref={scrollContainerRef}
        onScroll={onScroll}
        flex="1"
        overflowY="auto"
        overflowX="hidden"
        position="relative"
      >
        <Box h={`${topSpacer}px`} />

        {visibleSlice.map((row) => {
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
              draggable={!compactMobileSplit}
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
              {!compactMobileSplit && (
                <Box
                  w="11"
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
                minW="0"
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
                          backgroundColor:
                            task.color || currentProject?.settings.defaultTaskColor || '#4f46e5',
                        }}
                      />
                    )}
                  </Center>
                )}

                {isCellEditing('title') ? (
                  <InlineTextInput
                    initialValue={task.title}
                    onCommit={(val) => {
                      const trimmed = val.trim();
                      if (trimmed && trimmed !== task.title) {
                        updateTask(task.id, { title: trimmed });
                      }
                      setEditingCell(null);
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
              {!compactMobileSplit && (
                <Box
                  w="20"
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
              {!compactMobileSplit && (
                <Center
                  w="74px"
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
                      onCommit={(val) => {
                        if (val && val !== task.startDate) {
                          updateTask(task.id, { startDate: val });
                        }
                        setEditingCell(null);
                      }}
                      onCancel={() => setEditingCell(null)}
                    />
                  ) : (
                    formatShortDate(row.startDate)
                  )}
                </Center>
              )}

              {/* End Date Cell */}
              {!compactMobileSplit && (
                <Center
                  w="74px"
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
                      onCommit={(val) => {
                        if (val && val !== task.endDate) {
                          updateTask(task.id, { endDate: val });
                        }
                        setEditingCell(null);
                      }}
                      onCancel={() => setEditingCell(null)}
                    />
                  ) : (
                    formatShortDate(row.endDate)
                  )}
                </Center>
              )}

              {/* Working Days Cell */}
              {!compactMobileSplit && (
                <Box
                  w="12"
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
              {!compactMobileSplit && (
                <Box
                  w="12"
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

              {/* Progress Cell */}
              {!compactMobileSplit && (
                <Flex
                  w="16"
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
                      onCommit={(val) => {
                        updateTask(task.id, { progress: val });
                        setEditingCell(null);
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
                        rangeColor={
                          row.progress >= 100
                            ? '#10b981'
                            : task.color || currentProject?.settings.defaultTaskColor || '#4f46e5'
                        }
                      />
                    </>
                  )}
                </Flex>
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
    </Flex>
  );
};

/* --- Inline Editor Helpers --- */

const InlineTextInput: React.FC<{
  initialValue: string;
  onCommit: (val: string) => void;
  onCancel: () => void;
}> = ({ initialValue, onCommit, onCancel }) => {
  const [val, setVal] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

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
      onBlur={() => onCommit(val)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          onCommit(val);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
    />
  );
};

const InlineDateInput: React.FC<{
  initialValue: string;
  onCommit: (val: string) => void;
  onCancel: () => void;
}> = ({ initialValue, onCommit, onCancel }) => {
  const [val, setVal] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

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
      onBlur={() => onCommit(val)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          onCommit(val);
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
    />
  );
};

const InlineNumberInput: React.FC<{
  initialValue: number;
  onCommit: (val: number) => void;
  onCancel: () => void;
}> = ({ initialValue, onCommit, onCancel }) => {
  const [val, setVal] = useState(String(initialValue));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const num = Number(val);
    onCommit(Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : initialValue);
  };

  return (
    <Input
      ref={inputRef}
      type="number"
      inputMode="numeric"
      enterKeyHint="done"
      size="xs"
      h="6"
      px="1"
      w="full"
      textAlign="right"
      fontFamily="mono"
      fontSize={{ base: 'md', sm: 'xs' }}
      bg="bg"
      borderColor="indigo.500"
      min={0}
      max={100}
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={submit}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
    />
  );
};
