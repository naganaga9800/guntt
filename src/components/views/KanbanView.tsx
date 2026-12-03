import React, { useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Center,
  Flex,
  HStack,
  Input,
  NativeSelect,
  Progress,
  Text,
  VStack,
} from '@yamada-ui/react';
import { AlertTriangle, Calendar, Diamond, Flame, Plus } from 'lucide-react';
import type { ComputedTaskRow, Member } from '../../domain/types';
import { formatShortDate } from '../../domain/dateUtils';
import { formatVarianceDays } from '../../domain/variance';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

interface KanbanViewProps {
  rows: ComputedTaskRow[];
}

interface KanbanColumn {
  key: string;
  label: string;
  color: string;
  items: ComputedTaskRow[];
}

export const KanbanView: React.FC<KanbanViewProps> = ({ rows }) => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const updateTask = useProjectStore((s) => s.updateTask);
  const updateTaskCustomField = useProjectStore((s) => s.updateTaskCustomField);
  const addTask = useProjectStore((s) => s.addTask);

  const openInspector = useUiStore((s) => s.openInspector);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const pushToast = useUiStore((s) => s.pushToast);

  const selectFields = useMemo(
    () =>
      (currentProject?.customFieldDefs ?? []).filter(
        (d) => d.type === 'select' && (d.options?.length ?? 0) > 0
      ),
    [currentProject?.customFieldDefs]
  );

  const [laneAxis, setLaneAxis] = useState<string>('status'); // 'status' | `cf:${fieldId}`
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [quickTitles, setQuickTitles] = useState<Record<string, string>>({});

  const members = currentProject?.members ?? [];
  const memberMap = useMemo(
    () => new Map<string, Member>(members.map((m) => [m.id, m])),
    [members]
  );

  // リーフタスクのみをカード表示（サマリーやフィルタ祖先は除く）
  const leafRows = useMemo(
    () => rows.filter((r) => !r.hasChildren && !r.isAncestorOnly),
    [rows]
  );

  const activeSelectField = useMemo(() => {
    if (!laneAxis.startsWith('cf:')) return null;
    const id = laneAxis.slice(3);
    return selectFields.find((f) => f.id === id) ?? null;
  }, [laneAxis, selectFields]);

  const columns: KanbanColumn[] = useMemo(() => {
    if (activeSelectField) {
      const cols: KanbanColumn[] = (activeSelectField.options ?? []).map((opt) => ({
        key: opt.id,
        label: opt.label,
        color: opt.color,
        items: [],
      }));
      cols.push({
        key: '__empty__',
        label: '未設定',
        color: '#94a3b8',
        items: [],
      });
      const colMap = new Map(cols.map((c) => [c.key, c]));
      for (const r of leafRows) {
        const val = r.task.customFields?.[activeSelectField.id];
        const key = typeof val === 'string' && colMap.has(val) ? val : '__empty__';
        colMap.get(key)!.items.push(r);
      }
      return cols;
    }

    const notStarted: KanbanColumn = {
      key: 'not_started',
      label: '未着手 (0%)',
      color: '#64748b',
      items: [],
    };
    const inProgress: KanbanColumn = {
      key: 'in_progress',
      label: '進行中 (1〜99%)',
      color: '#4f46e5',
      items: [],
    };
    const completed: KanbanColumn = {
      key: 'completed',
      label: '完了 (100%)',
      color: '#059669',
      items: [],
    };

    for (const r of leafRows) {
      if (r.progress >= 100) completed.items.push(r);
      else if (r.progress > 0) inProgress.items.push(r);
      else notStarted.items.push(r);
    }
    return [notStarted, inProgress, completed];
  }, [activeSelectField, leafRows]);

  const handleDropToColumn = (targetColKey: string) => {
    const taskId = dragTaskId;
    setDragTaskId(null);
    setDragOverCol(null);
    if (!taskId) return;

    const targetRow = leafRows.find((r) => r.task.id === taskId);
    if (!targetRow) return;

    if (activeSelectField) {
      const nextVal = targetColKey === '__empty__' ? null : targetColKey;
      const curVal = targetRow.task.customFields?.[activeSelectField.id] ?? null;
      if (curVal === nextVal) return;
      updateTaskCustomField(taskId, activeSelectField.id, nextVal);
      const colLabel = columns.find((c) => c.key === targetColKey)?.label ?? '';
      pushToast(`「${targetRow.task.title}」を ${colLabel} へ移動しました`, 'info', true);
    } else {
      let nextProgress = targetRow.progress;
      if (targetColKey === 'not_started') nextProgress = 0;
      else if (targetColKey === 'in_progress') {
        nextProgress =
          targetRow.progress > 0 && targetRow.progress < 100 ? targetRow.progress : 50;
      } else if (targetColKey === 'completed') nextProgress = 100;

      if (nextProgress === targetRow.progress) return;
      updateTask(taskId, { progress: nextProgress });
      const colLabel = columns.find((c) => c.key === targetColKey)?.label ?? '';
      pushToast(
        `「${targetRow.task.title}」を ${colLabel}（${nextProgress}%）へ更新しました`,
        'info',
        true
      );
    }
  };

  const handleQuickAddInColumn = (e: React.FormEvent, colKey: string) => {
    e.preventDefault();
    const title = (quickTitles[colKey] ?? '').trim();
    if (!title) return;

    const initialProgress =
      !activeSelectField && colKey === 'completed'
        ? 100
        : !activeSelectField && colKey === 'in_progress'
          ? 50
          : 0;

    const created = addTask({ title, progress: initialProgress });
    if (created) {
      if (activeSelectField && colKey !== '__empty__') {
        updateTaskCustomField(created.id, activeSelectField.id, colKey);
      }
      setQuickTitles((prev) => ({ ...prev, [colKey]: '' }));
      pushToast(`タスク「${created.title}」を追加しました`, 'success', true);
    }
  };

  return (
    <Flex direction="column" flex="1" minH="0" overflow="hidden" bg="bg.subtle">
      {/* Kanban Sub-Header */}
      <Flex
        align="center"
        justify="space-between"
        px="4"
        py="2"
        bg="bg"
        borderBottomWidth="1px"
        borderColor="border"
        gap="2"
        flexWrap="wrap"
      >
        <HStack gap="2" flexShrink={0}>
          <Text
            fontSize="xs"
            fontWeight="semibold"
            color="fg.muted"
            whiteSpace="nowrap"
            flexShrink={0}
          >
            カンバン列の軸:
          </Text>
          <NativeSelect.Root
            size="xs"
            rootProps={{ w: { base: '200px', sm: '240px' }, flexShrink: 0 }}
            bg="bg"
            value={laneAxis}
            onChange={(e) => setLaneAxis(e.target.value)}
          >
            <NativeSelect.Option value="status">進捗状態（未着手/進行中/完了）</NativeSelect.Option>
            {selectFields.map((f) => (
              <NativeSelect.Option key={f.id} value={`cf:${f.id}`}>
                カスタム項目: {f.name}
              </NativeSelect.Option>
            ))}
          </NativeSelect.Root>
        </HStack>
        <Text fontSize="11px" color="fg.muted">
          カードをドラッグ＆ドロップして列移動（Undo/Redo 連動） / 表示中 {leafRows.length} 件
        </Text>
      </Flex>

      {/* Columns Board */}
      <Flex flex="1" minH="0" overflowX="auto" overflowY="hidden" p="3" gap="3" align="stretch">
        {columns.map((col) => {
          const isOver = dragOverCol === col.key;
          const colHours = col.items.reduce((acc, r) => acc + (r.task.estimatedHours ?? 0), 0);
          return (
            <Flex
              key={col.key}
              direction="column"
              w={{ base: '270px', sm: '300px' }}
              flexShrink={0}
              rounded="xl"
              bg={isOver ? 'indigo.subtle' : 'bg'}
              borderWidth="1px"
              borderColor={isOver ? 'indigo.500' : 'border'}
              transition="border-color 0.15s, background-color 0.15s"
              overflow="hidden"
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverCol !== col.key) setDragOverCol(col.key);
              }}
              onDragLeave={() => {
                if (dragOverCol === col.key) setDragOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropToColumn(col.key);
              }}
            >
              {/* Column Header */}
              <Flex
                align="center"
                justify="space-between"
                px="3"
                py="2.5"
                borderBottomWidth="1px"
                borderColor="border.subtle"
                bg="bg.subtle"
              >
                <HStack gap="2" minW="0">
                  <Box
                    w="2.5"
                    h="2.5"
                    rounded="full"
                    flexShrink={0}
                    style={{ backgroundColor: col.color }}
                  />
                  <Text fontSize="xs" fontWeight="bold" truncated>
                    {col.label}
                  </Text>
                  <Badge size="sm" variant="subtle" colorScheme="gray">
                    {col.items.length}
                  </Badge>
                </HStack>
                {colHours > 0 && (
                  <Text fontSize="10px" fontFamily="mono" color="fg.muted">
                    {colHours}h
                  </Text>
                )}
              </Flex>

              {/* Cards List */}
              <VStack flex="1" minH="0" overflowY="auto" p="2.5" gap="2" align="stretch">
                {col.items.length === 0 ? (
                  <Center
                    py="8"
                    rounded="lg"
                    borderWidth="1px"
                    borderStyle="dashed"
                    borderColor="border"
                    fontSize="11px"
                    color="fg.subtle"
                  >
                    ここへカードをドロップ
                  </Center>
                ) : (
                  col.items.map((row) => {
                    const { task } = row;
                    const isMilestone = row.effectiveType === 'milestone';
                    return (
                      <Box
                        key={task.id}
                        draggable
                        onDragStart={(e) => {
                          setDragTaskId(task.id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', task.id);
                        }}
                        onDragEnd={() => {
                          setDragTaskId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => openInspector(task.id)}
                        p="2.5"
                        rounded="lg"
                        bg="bg"
                        borderWidth="1px"
                        borderColor="border"
                        borderLeftWidth="3px"
                        cursor="pointer"
                        _hover={{ shadow: 'sm', borderColor: 'indigo.400' }}
                        transition="box-shadow 0.15s"
                        style={{ borderLeftColor: row.resolvedColor }}
                      >
                        <Flex align="center" justify="space-between" gap="1" mb="1">
                          <HStack gap="1">
                            <Text fontSize="10px" fontFamily="mono" color="fg.subtle">
                              {row.wbsNumber}
                            </Text>
                            {isMilestone && (
                              <Diamond
                                size={11}
                                color="#f59e0b"
                                fill="rgba(245, 158, 11, 0.3)"
                              />
                            )}
                            {showCriticalPath && row.isCritical && (
                              <Flame size={11} color="#e11d48" />
                            )}
                            {row.constraintViolated && (
                              <AlertTriangle size={11} color="#d97706" />
                            )}
                          </HStack>
                          {row.endVarianceDays !== null && row.endVarianceDays !== 0 && (
                            <Badge
                              size="sm"
                              variant="subtle"
                              fontFamily="mono"
                              fontSize="9px"
                              colorScheme={row.endVarianceDays > 0 ? 'rose' : 'emerald'}
                            >
                              {formatVarianceDays(row.endVarianceDays)}
                            </Badge>
                          )}
                        </Flex>

                        <Text fontSize="xs" fontWeight="semibold" color="fg" mb="2" lineClamp={2}>
                          {task.title}
                        </Text>

                        <Flex align="center" justify="space-between" gap="2" mb="1.5">
                          <HStack gap="1" fontSize="10px" fontFamily="mono" color="fg.muted">
                            <Calendar size={10} />
                            <Text>
                              {formatShortDate(row.startDate)}
                              {!isMilestone && `〜${formatShortDate(row.endDate)}`}
                            </Text>
                          </HStack>
                          <HStack gap="0">
                            {task.assigneeIds.slice(0, 3).map((mId, idx) => {
                              const m = memberMap.get(mId);
                              if (!m) return null;
                              return (
                                <Center
                                  key={m.id}
                                  w="5"
                                  h="5"
                                  rounded="full"
                                  fontSize="9px"
                                  fontWeight="bold"
                                  color="white"
                                  ml={idx > 0 ? '-1' : '0'}
                                  borderWidth="1px"
                                  borderColor="bg"
                                  title={m.name}
                                  style={{ backgroundColor: m.color }}
                                >
                                  {m.name.slice(0, 1)}
                                </Center>
                              );
                            })}
                          </HStack>
                        </Flex>

                        <HStack gap="2" align="center">
                          <Box flex="1">
                            <Progress
                              size="xs"
                              shape="circle"
                              value={row.progress}
                              rangeColor={row.progress >= 100 ? '#10b981' : row.resolvedColor}
                            />
                          </Box>
                          <Text fontSize="10px" fontFamily="mono" color="fg.muted">
                            {row.progress}%
                          </Text>
                        </HStack>
                      </Box>
                    );
                  })
                )}
              </VStack>

              {/* Quick Add Form */}
              <Box
                as="form"
                onSubmit={(e) => handleQuickAddInColumn(e, col.key)}
                p="2"
                borderTopWidth="1px"
                borderColor="border.subtle"
                bg="bg.subtle"
              >
                <HStack gap="1">
                  <Input
                    size="xs"
                    flex="1"
                    minW="0"
                    bg="bg"
                    enterKeyHint="done"
                    fontSize={{ base: 'md', sm: 'xs' }}
                    value={quickTitles[col.key] ?? ''}
                    onChange={(e) =>
                      setQuickTitles((prev) => ({ ...prev, [col.key]: e.target.value }))
                    }
                    placeholder="タスクを追加..."
                  />
                  <Button
                    type="submit"
                    size="xs"
                    colorScheme="indigo"
                    variant="subtle"
                    flexShrink={0}
                    px="2"
                    startIcon={<Plus size={12} />}
                    disabled={!(quickTitles[col.key] ?? '').trim()}
                  >
                    追加
                  </Button>
                </HStack>
              </Box>
            </Flex>
          );
        })}
      </Flex>
    </Flex>
  );
};
