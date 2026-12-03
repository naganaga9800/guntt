import React, { useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Drawer,
  Flex,
  Grid,
  HStack,
  IconButton,
  Input,
  NativeSelect,
  Slider,
  Text,
  Textarea,
  VStack,
} from '@yamada-ui/react';
import {
  AlertTriangle,
  Clock,
  Copy,
  Diamond,
  Flame,
  Link2,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  TASK_COLORS,
  type ComputedTaskRow,
  type DependencyType,
  type ScheduleConstraintType,
  type TaskAllocation,
} from '../../domain/types';
import { formatVarianceDays } from '../../domain/variance';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { useIsMobile } from '../../hooks/useIsMobile';

interface TaskInspectorDrawerProps {
  allRows: ComputedTaskRow[];
}

export const TaskInspectorDrawer: React.FC<TaskInspectorDrawerProps> = ({ allRows }) => {
  const inspectorTaskId = useUiStore((s) => s.inspectorTaskId);
  const openInspector = useUiStore((s) => s.openInspector);
  const pushToast = useUiStore((s) => s.pushToast);

  const currentProject = useProjectStore((s) => s.currentProject);
  const tasks = useProjectStore((s) => s.tasks);
  const dependencies = useProjectStore((s) => s.dependencies);
  const updateTask = useProjectStore((s) => s.updateTask);
  const updateTaskCustomField = useProjectStore((s) => s.updateTaskCustomField);
  const addTask = useProjectStore((s) => s.addTask);
  const duplicateTasks = useProjectStore((s) => s.duplicateTasks);
  const deleteTasks = useProjectStore((s) => s.deleteTasks);
  const addDependency = useProjectStore((s) => s.addDependency);
  const updateDependency = useProjectStore((s) => s.updateDependency);
  const deleteDependency = useProjectStore((s) => s.deleteDependency);

  const [newPredId, setNewPredId] = useState('');
  const [newPredType, setNewPredType] = useState<DependencyType>('FS');
  const [newPredLag, setNewPredLag] = useState(0);
  const isMobile = useIsMobile();

  const row = inspectorTaskId ? allRows.find((r) => r.task.id === inspectorTaskId) : undefined;
  const isOpen = Boolean(row && currentProject);

  if (!isOpen || !row || !currentProject) {
    return null;
  }

  const { task } = row;
  const isSummary = row.effectiveType === 'summary';
  const isMilestone = row.effectiveType === 'milestone';

  const incomingDeps = dependencies.filter((d) => d.toTaskId === task.id);
  const outgoingDeps = dependencies.filter((d) => d.fromTaskId === task.id);
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const rowMap = new Map(allRows.map((r) => [r.task.id, r]));

  const candidatePreds = allRows.filter(
    (r) =>
      r.task.id !== task.id &&
      !incomingDeps.some((d) => d.fromTaskId === r.task.id)
  );

  const handleAddPred = () => {
    if (!newPredId) return;
    const res = addDependency(newPredId, task.id, newPredType, newPredLag);
    if (res.ok) {
      setNewPredId('');
      setNewPredLag(0);
      pushToast('先行タスクを接続しました', 'success', true);
    } else if (res.error) {
      pushToast(res.error, 'error');
    }
  };

  return (
    <Drawer.Root
      open={isOpen}
      onClose={() => openInspector(null)}
      placement="inline-end"
      size={isMobile ? 'full' : 'md'}
      withCloseButton={false}
    >
      <Drawer.Content>
        <Drawer.Header
          borderBottomWidth="1px"
          borderColor="border"
          py="3"
          px="4"
          justifyContent="space-between"
        >
          <HStack gap="2">
            <Badge size="sm" variant="subtle" fontFamily="mono">
              WBS {row.wbsNumber}
            </Badge>
            {row.isCritical && (
              <Badge size="sm" variant="subtle" colorScheme="rose" fullRounded>
                <HStack gap="1">
                  <Flame size={11} />
                  <Text>CP</Text>
                </HStack>
              </Badge>
            )}
          </HStack>
          <HStack gap="1.5">
            <Button
              display={{ base: 'inline-flex', md: 'none' }}
              size="xs"
              colorScheme="indigo"
              variant="solid"
              onClick={() => openInspector(null)}
            >
              完了
            </Button>
            <IconButton
              display={{ base: 'none', md: 'inline-flex' }}
              size="xs"
              variant="ghost"
              aria-label="閉じる"
              icon={<X size={16} />}
              onClick={() => openInspector(null)}
            />
          </HStack>
        </Drawer.Header>

        <Drawer.Body p="4" overflowY="auto">
          <VStack gap="5" align="stretch" fontSize="xs">
            {/* Title */}
            <Box>
              <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1">
                タスク名
              </Text>
              <Input
                size="sm"
                enterKeyHint="done"
                fontSize={{ base: 'md', md: 'sm' }}
                fontWeight="semibold"
                value={task.title}
                onChange={(e) => updateTask(task.id, { title: e.target.value })}
              />
            </Box>

            {/* Type */}
            <Box>
              <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1">
                種別
              </Text>
              {isSummary ? (
                <Box px="3" py="2" rounded="lg" bg="bg.subtle" color="fg.muted">
                  サマリータスク（子タスクから日程・進捗を自動集計）
                </Box>
              ) : (
                <Grid templateColumns="repeat(2, 1fr)" gap="2">
                  <Button
                    size="sm"
                    variant={!isMilestone ? 'subtle' : 'outline'}
                    colorScheme={!isMilestone ? 'indigo' : undefined}
                    onClick={() => updateTask(task.id, { type: 'task' })}
                  >
                    通常タスク
                  </Button>
                  <Button
                    size="sm"
                    variant={isMilestone ? 'subtle' : 'outline'}
                    colorScheme={isMilestone ? 'amber' : undefined}
                    startIcon={<Diamond size={13} />}
                    onClick={() =>
                      updateTask(task.id, { type: 'milestone', endDate: task.startDate })
                    }
                  >
                    マイルストーン
                  </Button>
                </Grid>
              )}
            </Box>

            {/* Schedule Dates */}
            <Grid templateColumns="repeat(2, 1fr)" gap="2.5">
              <Box>
                <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1">
                  開始日
                </Text>
                <Input
                  type="date"
                  size="sm"
                  disabled={isSummary}
                  value={row.startDate}
                  onChange={(e) => {
                    if (e.target.value) updateTask(task.id, { startDate: e.target.value });
                  }}
                />
              </Box>
              <Box>
                <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1">
                  終了日
                </Text>
                <Input
                  type="date"
                  size="sm"
                  disabled={isSummary || isMilestone}
                  value={row.endDate}
                  onChange={(e) => {
                    if (e.target.value) updateTask(task.id, { endDate: e.target.value });
                  }}
                />
              </Box>
            </Grid>

            {/* Duration & Total/Free Float */}
            <Flex
              align="center"
              justify="space-between"
              wrap="wrap"
              gap="1.5"
              px="3"
              py="2"
              rounded="lg"
              bg="bg.subtle"
              borderWidth="1px"
              borderColor="border.subtle"
              fontSize="11px"
              color="fg.emphasized"
            >
              <Text>
                期間: <strong>{isMilestone ? '0日' : `${row.workingDays}営業日`}</strong> (暦
                {row.durationDays}日)
              </Text>
              {row.totalFloatDays !== null && (
                <HStack gap="2" fontFamily="mono">
                  <Text title="トータルフロート（プロジェクト完了日を遅らせずに許容できる余裕営業日）">
                    TF:{' '}
                    <Text
                      as="strong"
                      color={row.totalFloatDays <= 0 ? 'fg.error' : undefined}
                    >
                      {row.totalFloatDays}日
                    </Text>
                  </Text>
                  {row.freeFloatDays !== null && (
                    <Text title="フリーフロート（直近後続タスクを遅らせずに許容できる余裕営業日）">
                      FF: <strong>{row.freeFloatDays}日</strong>
                    </Text>
                  )}
                </HStack>
              )}
            </Flex>

            {/* Schedule Constraint Warning Banner */}
            {row.constraintViolated && row.constraintMessage && (
              <HStack
                gap="2"
                px="3"
                py="2"
                rounded="lg"
                bg="rose.subtle"
                borderWidth="1px"
                borderColor="rose.muted"
                color="fg.error"
                fontSize="11px"
              >
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <Text>{row.constraintMessage}</Text>
              </HStack>
            )}

            {/* Schedule Constraints (S4) & Plan vs Actual (M2) & Pin (M1) */}
            {!isSummary && (
              <VStack
                gap="2.5"
                p="3"
                rounded="lg"
                bg="bg.subtle"
                borderWidth="1px"
                borderColor="border.subtle"
                align="stretch"
              >
                <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
                  スケジュール制約（S4）
                </Text>
                <Grid templateColumns="repeat(2, 1fr)" gap="2">
                  <Box>
                    <Text fontSize="10px" color="fg.muted" mb="0.5">
                      制約タイプ
                    </Text>
                    <NativeSelect.Root
                      size="xs"
                      bg="bg"
                      value={task.constraintType ?? 'ASAP'}
                      onChange={(e) => {
                        const nextType = e.target.value as ScheduleConstraintType;
                        updateTask(task.id, {
                          constraintType: nextType,
                          constraintDate:
                            nextType === 'ASAP'
                              ? undefined
                              : task.constraintDate ??
                                (nextType === 'FNLT' ? row.endDate : row.startDate),
                        });
                      }}
                    >
                      <NativeSelect.Option value="ASAP">ASAP (できるだけ早く)</NativeSelect.Option>
                      <NativeSelect.Option value="SNET">SNET (指定日以降に開始)</NativeSelect.Option>
                      <NativeSelect.Option value="FNLT">FNLT (指定日までに終了)</NativeSelect.Option>
                      <NativeSelect.Option value="MSO">MSO (指定日に必ず開始)</NativeSelect.Option>
                    </NativeSelect.Root>
                  </Box>
                  <Box>
                    <Text fontSize="10px" color="fg.muted" mb="0.5">
                      制約日
                    </Text>
                    <Input
                      type="date"
                      size="xs"
                      bg="bg"
                      disabled={(task.constraintType ?? 'ASAP') === 'ASAP'}
                      value={task.constraintDate ?? ''}
                      onChange={(e) =>
                        updateTask(task.id, {
                          constraintDate: e.target.value || undefined,
                        })
                      }
                    />
                  </Box>
                </Grid>

                <Box pt="2" borderTopWidth="1px" borderColor="border.subtle">
                  <Flex align="center" justify="space-between" mb="1.5">
                    <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
                      予実管理（計画 vs 実績）
                    </Text>
                    {row.endVarianceDays !== null && (
                      <Badge
                        size="sm"
                        variant="subtle"
                        fontFamily="mono"
                        colorScheme={
                          row.endVarianceDays > 0
                            ? 'rose'
                            : row.endVarianceDays < 0
                              ? 'emerald'
                              : 'gray'
                        }
                      >
                        終了差 {formatVarianceDays(row.endVarianceDays)}
                      </Badge>
                    )}
                  </Flex>

                  {task.baselineStartDate && task.baselineEndDate && (
                    <Text fontSize="11px" color="fg.muted" fontFamily="mono" mb="1.5">
                      計画(基準線): {task.baselineStartDate} 〜 {task.baselineEndDate}
                    </Text>
                  )}

                  <Grid templateColumns="repeat(2, 1fr)" gap="2" mb="2">
                    <Box>
                      <Text fontSize="10px" color="fg.muted" mb="0.5">
                        実績開始日
                      </Text>
                      <Input
                        type="date"
                        size="xs"
                        bg="bg"
                        value={task.actualStartDate ?? ''}
                        onChange={(e) =>
                          updateTask(task.id, {
                            actualStartDate: e.target.value || undefined,
                          })
                        }
                      />
                    </Box>
                    <Box>
                      <Text fontSize="10px" color="fg.muted" mb="0.5">
                        実績終了日
                      </Text>
                      <Input
                        type="date"
                        size="xs"
                        bg="bg"
                        value={task.actualEndDate ?? ''}
                        onChange={(e) =>
                          updateTask(task.id, {
                            actualEndDate: e.target.value || undefined,
                          })
                        }
                      />
                    </Box>
                  </Grid>

                  <Checkbox
                    size="sm"
                    colorScheme="indigo"
                    checked={Boolean(task.pinned)}
                    onChange={(e) => updateTask(task.id, { pinned: e.target.checked })}
                  >
                    <HStack gap="1">
                      <Pin size={12} />
                      <Text fontSize="11px">日程を固定（自動スケジュール連動で動かさない）</Text>
                    </HStack>
                  </Checkbox>
                </Box>
              </VStack>
            )}

            {/* Effort & Resource Allocations (S1) */}
            {!isSummary && !isMilestone && (
              <VStack
                gap="2"
                p="3"
                rounded="lg"
                bg="bg.subtle"
                borderWidth="1px"
                borderColor="border.subtle"
                align="stretch"
              >
                <HStack gap="1">
                  <Clock size={12} />
                  <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
                    工数・リソース配分（負荷管理用）
                  </Text>
                </HStack>
                <Grid templateColumns="repeat(2, 1fr)" gap="2">
                  <Box>
                    <Text fontSize="10px" color="fg.muted" mb="0.5">
                      見積工数 (時間)
                    </Text>
                    <Input
                      type="number"
                      min={0}
                      step={0.5}
                      size="xs"
                      bg="bg"
                      fontFamily="mono"
                      fontSize={{ base: 'md', md: 'xs' }}
                      placeholder="未設定時は100%占有"
                      value={task.estimatedHours ?? ''}
                      onChange={(e) =>
                        updateTask(task.id, {
                          estimatedHours:
                            e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                        })
                      }
                    />
                  </Box>
                  <Box>
                    <Text fontSize="10px" color="fg.muted" mb="0.5">
                      実績工数 (時間)
                    </Text>
                    <Input
                      type="number"
                      min={0}
                      step={0.5}
                      size="xs"
                      bg="bg"
                      fontFamily="mono"
                      fontSize={{ base: 'md', md: 'xs' }}
                      placeholder="0"
                      value={task.actualHours ?? ''}
                      onChange={(e) =>
                        updateTask(task.id, {
                          actualHours:
                            e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                        })
                      }
                    />
                  </Box>
                </Grid>

                {task.assigneeIds.length > 0 && (
                  <VStack gap="1.5" align="stretch" pt="1">
                    <Text fontSize="10px" color="fg.muted">
                      担当者別の予定工数 (h) / 稼働率 (%)
                    </Text>
                    {task.assigneeIds.map((mId) => {
                      const member = currentProject.members.find((m) => m.id === mId);
                      if (!member) return null;
                      const alloc = (task.allocations ?? []).find((a) => a.memberId === mId);
                      const upsertAlloc = (patch: Partial<TaskAllocation>) => {
                        const rest = (task.allocations ?? []).filter((a) => a.memberId !== mId);
                        const merged: TaskAllocation = {
                          memberId: mId,
                          plannedHours: alloc?.plannedHours,
                          allocationPercent: alloc?.allocationPercent,
                          ...patch,
                        };
                        const hasVal =
                          merged.plannedHours !== undefined ||
                          merged.allocationPercent !== undefined;
                        updateTask(task.id, {
                          allocations: hasVal ? [...rest, merged] : rest,
                        });
                      };

                      return (
                        <HStack key={mId} gap="1.5" align="center">
                          <Box
                            w="2"
                            h="2"
                            rounded="full"
                            flexShrink={0}
                            style={{ backgroundColor: member.color }}
                          />
                          <Text fontSize="11px" flex="1" minW="0" truncated>
                            {member.name}
                          </Text>
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            size="xs"
                            w="62px"
                            bg="bg"
                            fontFamily="mono"
                            placeholder="h"
                            title="予定合計工数 (時間)"
                            value={alloc?.plannedHours ?? ''}
                            onChange={(e) =>
                              upsertAlloc({
                                plannedHours:
                                  e.target.value === ''
                                    ? undefined
                                    : Math.max(0, Number(e.target.value)),
                              })
                            }
                          />
                          <Input
                            type="number"
                            min={0}
                            max={200}
                            step={10}
                            size="xs"
                            w="58px"
                            bg="bg"
                            fontFamily="mono"
                            placeholder="%"
                            title="日次稼働率 (%)"
                            value={alloc?.allocationPercent ?? ''}
                            onChange={(e) =>
                              upsertAlloc({
                                allocationPercent:
                                  e.target.value === ''
                                    ? undefined
                                    : Math.max(0, Number(e.target.value)),
                              })
                            }
                          />
                        </HStack>
                      );
                    })}
                  </VStack>
                )}
              </VStack>
            )}

            {/* Progress */}
            <Box>
              <Flex align="center" justify="space-between" mb="2">
                <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
                  進捗率
                </Text>
                <Text fontFamily="mono" fontWeight="bold">
                  {row.progress}%
                </Text>
              </Flex>
              <Slider.Root
                min={0}
                max={100}
                step={5}
                colorScheme="indigo"
                disabled={isSummary}
                value={row.progress}
                onChange={(val) => updateTask(task.id, { progress: val })}
              />
              {!isSummary && (
                <HStack gap="1" mt="2">
                  {[0, 25, 50, 75, 100].map((v) => (
                    <Button
                      key={v}
                      flex="1"
                      size="xs"
                      fontFamily="mono"
                      variant={row.progress === v ? 'solid' : 'outline'}
                      colorScheme={row.progress === v ? 'indigo' : undefined}
                      onClick={() => updateTask(task.id, { progress: v })}
                    >
                      {v}%
                    </Button>
                  ))}
                </HStack>
              )}
            </Box>

            {/* Assignees */}
            <Box>
              <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1.5">
                担当者
              </Text>
              <Flex wrap="wrap" gap="1.5">
                {currentProject.members.map((m) => {
                  const active = task.assigneeIds.includes(m.id);
                  return (
                    <Button
                      key={m.id}
                      size="xs"
                      rounded="full"
                      variant={active ? 'subtle' : 'outline'}
                      colorScheme={active ? 'indigo' : undefined}
                      onClick={() => {
                        const next = active
                          ? task.assigneeIds.filter((id) => id !== m.id)
                          : [...task.assigneeIds, m.id];
                        updateTask(task.id, { assigneeIds: next });
                      }}
                    >
                      <HStack gap="1.5">
                        <Box
                          w="2"
                          h="2"
                          rounded="full"
                          style={{ backgroundColor: m.color }}
                        />
                        <Text>{m.name}</Text>
                      </HStack>
                    </Button>
                  );
                })}
              </Flex>
            </Box>

            {/* Bar Color */}
            <Box>
              <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1.5">
                バーカラー
              </Text>
              <Flex wrap="wrap" gap="2">
                {TASK_COLORS.map((c) => {
                  const selected =
                    (task.color || currentProject.settings.defaultTaskColor) === c;
                  return (
                    <Box
                      as="button"
                      key={c}
                      type="button"
                      w="6"
                      h="6"
                      rounded="full"
                      cursor="pointer"
                      transition="transform 0.15s"
                      transform={selected ? 'scale(1.15)' : undefined}
                      _hover={{ transform: 'scale(1.15)' }}
                      style={{
                        backgroundColor: c,
                        boxShadow: selected ? `0 0 0 2px #fff, 0 0 0 4px ${c}` : undefined,
                      }}
                      onClick={() => updateTask(task.id, { color: c })}
                    />
                  );
                })}
              </Flex>
            </Box>

            {/* Dependencies */}
            <Box>
              <HStack gap="1" fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1.5">
                <Link2 size={13} />
                <Text>先行タスク（依存関係）</Text>
              </HStack>

              {incomingDeps.length === 0 ? (
                <Text fontSize="11px" color="fg.subtle" mb="2">
                  先行タスクはありません
                </Text>
              ) : (
                <VStack gap="1.5" mb="2" align="stretch">
                  {incomingDeps.map((dep) => {
                    const pred = taskMap.get(dep.fromTaskId);
                    const predWbs = rowMap.get(dep.fromTaskId)?.wbsNumber;
                    return (
                      <HStack
                        key={dep.id}
                        gap="1.5"
                        p="1.5"
                        rounded="lg"
                        bg="bg.subtle"
                        borderWidth="1px"
                        borderColor="border.subtle"
                      >
                        <Text fontFamily="mono" fontSize="10px" color="fg.subtle">
                          {predWbs}
                        </Text>
                        <Text truncated flex="1" fontSize="xs">
                          {pred?.title ?? '(削除済)'}
                        </Text>
                        <NativeSelect.Root
                          size="xs"
                          rootProps={{ w: '58px', flexShrink: 0 }}
                          bg="bg"
                          fontFamily="mono"
                          value={dep.type}
                          onChange={(e) =>
                            updateDependency(dep.id, {
                              type: e.target.value as DependencyType,
                            })
                          }
                        >
                          <NativeSelect.Option value="FS">FS</NativeSelect.Option>
                          <NativeSelect.Option value="SS">SS</NativeSelect.Option>
                          <NativeSelect.Option value="FF">FF</NativeSelect.Option>
                          <NativeSelect.Option value="SF">SF</NativeSelect.Option>
                        </NativeSelect.Root>
                        <Input
                          type="number"
                          size="xs"
                          w="48px"
                          bg="bg"
                          fontFamily="mono"
                          textAlign="right"
                          value={dep.lagDays}
                          onChange={(e) =>
                            updateDependency(dep.id, { lagDays: Number(e.target.value) || 0 })
                          }
                          title="ラグ日数"
                        />
                        <IconButton
                          size="xs"
                          variant="ghost"
                          colorScheme="red"
                          aria-label="依存関係を削除"
                          icon={<X size={13} />}
                          onClick={() => deleteDependency(dep.id)}
                        />
                      </HStack>
                    );
                  })}
                </VStack>
              )}

              <HStack gap="1.5">
                <NativeSelect.Root
                  size="xs"
                  rootProps={{ flex: '1', minW: '0' }}
                  value={newPredId}
                  onChange={(e) => setNewPredId(e.target.value)}
                >
                  <NativeSelect.Option value="">先行タスクを選択...</NativeSelect.Option>
                  {candidatePreds.map((r) => (
                    <NativeSelect.Option key={r.task.id} value={r.task.id}>
                      {r.wbsNumber} {r.task.title}
                    </NativeSelect.Option>
                  ))}
                </NativeSelect.Root>
                <NativeSelect.Root
                  size="xs"
                  rootProps={{ w: '62px', flexShrink: 0 }}
                  fontFamily="mono"
                  value={newPredType}
                  onChange={(e) => setNewPredType(e.target.value as DependencyType)}
                >
                  <NativeSelect.Option value="FS">FS</NativeSelect.Option>
                  <NativeSelect.Option value="SS">SS</NativeSelect.Option>
                  <NativeSelect.Option value="FF">FF</NativeSelect.Option>
                  <NativeSelect.Option value="SF">SF</NativeSelect.Option>
                </NativeSelect.Root>
                <IconButton
                  size="xs"
                  colorScheme="indigo"
                  variant="solid"
                  disabled={!newPredId}
                  aria-label="先行タスクを追加"
                  icon={<Plus size={14} />}
                  onClick={handleAddPred}
                />
              </HStack>

              {outgoingDeps.length > 0 && (
                <Text mt="2" fontSize="11px" color="fg.subtle">
                  後続タスク:{' '}
                  {outgoingDeps
                    .map(
                      (d) =>
                        `${rowMap.get(d.toTaskId)?.wbsNumber ?? ''} ${taskMap.get(d.toTaskId)?.title ?? ''}`
                    )
                    .join(', ')}
                </Text>
              )}
            </Box>

            {/* Custom Fields (M5) */}
            {(currentProject.customFieldDefs ?? []).length > 0 && (
              <VStack gap="2.5" align="stretch">
                <Text fontSize="11px" fontWeight="semibold" color="fg.muted">
                  カスタム項目
                </Text>
                {(currentProject.customFieldDefs ?? []).map((def) => {
                  const val = task.customFields?.[def.id] ?? null;
                  return (
                    <Box key={def.id}>
                      <Text fontSize="10px" color="fg.muted" mb="1">
                        {def.name}
                        {def.unit ? ` (${def.unit})` : ''}
                      </Text>
                      {def.type === 'select' ? (
                        <NativeSelect.Root
                          size="xs"
                          value={val ? String(val) : ''}
                          onChange={(e) =>
                            updateTaskCustomField(task.id, def.id, e.target.value || null)
                          }
                        >
                          <NativeSelect.Option value="">未設定</NativeSelect.Option>
                          {(def.options ?? []).map((opt) => (
                            <NativeSelect.Option key={opt.id} value={opt.id}>
                              {opt.label}
                            </NativeSelect.Option>
                          ))}
                        </NativeSelect.Root>
                      ) : def.type === 'multi_select' ? (
                        <Flex wrap="wrap" gap="1.5">
                          {(def.options ?? []).map((opt) => {
                            const selectedList = Array.isArray(val) ? val : [];
                            const active = selectedList.includes(opt.id);
                            return (
                              <Button
                                key={opt.id}
                                size="xs"
                                rounded="full"
                                variant={active ? 'subtle' : 'outline'}
                                colorScheme={active ? 'indigo' : undefined}
                                onClick={() => {
                                  const next = active
                                    ? selectedList.filter((id) => id !== opt.id)
                                    : [...selectedList, opt.id];
                                  updateTaskCustomField(task.id, def.id, next);
                                }}
                              >
                                <HStack gap="1">
                                  <Box
                                    w="2"
                                    h="2"
                                    rounded="full"
                                    style={{ backgroundColor: opt.color }}
                                  />
                                  <Text>{opt.label}</Text>
                                </HStack>
                              </Button>
                            );
                          })}
                        </Flex>
                      ) : def.type === 'checkbox' ? (
                        <Checkbox
                          size="sm"
                          colorScheme="indigo"
                          checked={Boolean(val)}
                          onChange={(e) =>
                            updateTaskCustomField(task.id, def.id, e.target.checked)
                          }
                        >
                          <Text fontSize="xs">{def.name}</Text>
                        </Checkbox>
                      ) : def.type === 'number' ? (
                        <Input
                          type="number"
                          size="xs"
                          fontFamily="mono"
                          fontSize={{ base: 'md', md: 'xs' }}
                          value={val !== null && val !== undefined ? String(val) : ''}
                          onChange={(e) =>
                            updateTaskCustomField(
                              task.id,
                              def.id,
                              e.target.value === '' ? null : Number(e.target.value)
                            )
                          }
                        />
                      ) : def.type === 'date' ? (
                        <Input
                          type="date"
                          size="xs"
                          value={val ? String(val) : ''}
                          onChange={(e) =>
                            updateTaskCustomField(task.id, def.id, e.target.value || null)
                          }
                        />
                      ) : (
                        <Input
                          size="xs"
                          enterKeyHint="done"
                          fontSize={{ base: 'md', md: 'xs' }}
                          value={val ? String(val) : ''}
                          onChange={(e) =>
                            updateTaskCustomField(task.id, def.id, e.target.value || null)
                          }
                        />
                      )}
                    </Box>
                  );
                })}
              </VStack>
            )}

            {/* Notes */}
            <Box>
              <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1">
                メモ・詳細
              </Text>
              <Textarea
                rows={4}
                size="sm"
                fontSize={{ base: 'md', md: 'xs' }}
                value={task.notes}
                onChange={(e) => updateTask(task.id, { notes: e.target.value })}
                placeholder="完了条件や補足事項を記入..."
              />
            </Box>
          </VStack>
        </Drawer.Body>

        <Drawer.Footer
          borderTopWidth="1px"
          borderColor="border"
          bg="bg.subtle"
          px="4"
          py="3"
          justifyContent="space-between"
        >
          <HStack gap="1.5">
            <Button
              size="xs"
              variant="outline"
              bg="bg"
              startIcon={<Plus size={13} />}
              onClick={() => {
                const child = addTask({ parentId: task.id });
                if (child) openInspector(child.id);
              }}
            >
              子タスク
            </Button>
            <Button
              size="xs"
              variant="outline"
              bg="bg"
              startIcon={<Copy size={13} />}
              onClick={() => {
                const ids = duplicateTasks([task.id]);
                if (ids[0]) openInspector(ids[0]);
                pushToast('タスクを複製しました', 'success', true);
              }}
            >
              複製
            </Button>
          </HStack>

          <Button
            size="xs"
            variant="subtle"
            colorScheme="red"
            startIcon={<Trash2 size={13} />}
            onClick={() => {
              const count = deleteTasks([task.id]);
              openInspector(null);
              pushToast(`${count}件のタスクを削除しました`, 'info', true);
            }}
          >
            削除
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer.Root>
  );
};
