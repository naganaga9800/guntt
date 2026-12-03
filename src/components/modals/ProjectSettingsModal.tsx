import React, { useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  Grid,
  HStack,
  IconButton,
  Input,
  Modal,
  NativeSelect,
  Tabs,
  Text,
  Textarea,
  VStack,
} from '@yamada-ui/react';
import { CalendarOff, GitBranch, Plus, Tag, Trash2, X } from 'lucide-react';
import {
  TASK_COLORS,
  type CalendarException,
  type CustomFieldType,
} from '../../domain/types';
import { generateId } from '../../domain/id';
import { todayISODate } from '../../domain/dateUtils';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

const WEEKDAY_LABELS = [
  { day: 1, label: '月' },
  { day: 2, label: '火' },
  { day: 3, label: '水' },
  { day: 4, label: '木' },
  { day: 5, label: '金' },
  { day: 6, label: '土' },
  { day: 0, label: '日' },
];

export const ProjectSettingsModal: React.FC = () => {
  const activeModal = useUiStore((s) => s.activeModal);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const pushToast = useUiStore((s) => s.pushToast);

  const currentProject = useProjectStore((s) => s.currentProject);
  const updateProjectMeta = useProjectStore((s) => s.updateProjectMeta);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const addCalendarExceptionRange = useProjectStore((s) => s.addCalendarExceptionRange);
  const removeCalendarException = useProjectStore((s) => s.removeCalendarException);
  const addMember = useProjectStore((s) => s.addMember);
  const updateMember = useProjectStore((s) => s.updateMember);
  const removeMember = useProjectStore((s) => s.removeMember);
  const addMemberLeave = useProjectStore((s) => s.addMemberLeave);
  const removeMemberLeave = useProjectStore((s) => s.removeMemberLeave);
  const addCustomFieldDef = useProjectStore((s) => s.addCustomFieldDef);
  const updateCustomFieldDef = useProjectStore((s) => s.updateCustomFieldDef);
  const deleteCustomFieldDef = useProjectStore((s) => s.deleteCustomFieldDef);
  const saveBaseline = useProjectStore((s) => s.saveBaseline);
  const clearBaseline = useProjectStore((s) => s.clearBaseline);

  const today = todayISODate();
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberColor, setNewMemberColor] = useState<string>(TASK_COLORS[0]);

  // 特別休業/稼働日登録フォーム
  const [exStart, setExStart] = useState(today);
  const [exEnd, setExEnd] = useState(today);
  const [exKind, setExKind] = useState<CalendarException['kind']>('holiday');
  const [exLabel, setExLabel] = useState('');

  // 個別休暇登録フォーム
  const [leaveMemberId, setLeaveMemberId] = useState('');
  const [leaveStart, setLeaveStart] = useState(today);
  const [leaveEnd, setLeaveEnd] = useState(today);
  const [leaveLabel, setLeaveLabel] = useState('');

  // ベースライン名称
  const [baselineLabel, setBaselineLabel] = useState('');

  // カスタム項目追加フォーム
  const [cfName, setCfName] = useState('');
  const [cfType, setCfType] = useState<CustomFieldType>('select');
  const [cfOptionsRaw, setCfOptionsRaw] = useState('');
  const [cfUnit, setCfUnit] = useState('');

  const isOpen = activeModal === 'settings' && Boolean(currentProject);
  if (!isOpen || !currentProject) return null;

  const { settings } = currentProject;
  const exceptions = currentProject.calendar?.exceptions ?? [];
  const customFieldDefs = currentProject.customFieldDefs ?? [];
  const activeLeaveMemberId = leaveMemberId || currentProject.members[0]?.id || '';

  const toggleWorkday = (day: number) => {
    const exists = settings.workdays.includes(day);
    const next = exists
      ? settings.workdays.filter((d) => d !== day)
      : [...settings.workdays, day].sort();
    if (next.length === 0) return;
    updateProjectSettings({ workdays: next });
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    addMember(newMemberName.trim(), newMemberColor);
    setNewMemberName('');
    setNewMemberColor(TASK_COLORS[(currentProject.members.length + 1) % TASK_COLORS.length]);
  };

  const handleAddException = (e: React.FormEvent) => {
    e.preventDefault();
    if (!exStart) return;
    const count = addCalendarExceptionRange(exStart, exEnd || exStart, exKind, exLabel);
    if (count > 0) {
      setExLabel('');
      pushToast(`${count}日分のカレンダー例外を登録しました`, 'success', true);
    }
  };

  const handleAddLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLeaveMemberId || !leaveStart) return;
    const lv = addMemberLeave(activeLeaveMemberId, leaveStart, leaveEnd || leaveStart, leaveLabel);
    if (lv) {
      setLeaveLabel('');
      pushToast('メンバー個別休暇を登録しました', 'success', true);
    }
  };

  const handleAddCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfName.trim()) return;
    const isSelect = cfType === 'select' || cfType === 'multi_select';
    const options = isSelect
      ? cfOptionsRaw
          .split(/[,、]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((label, i) => ({
            id: generateId('opt'),
            label,
            color: TASK_COLORS[i % TASK_COLORS.length],
          }))
      : undefined;

    const created = addCustomFieldDef({
      name: cfName.trim(),
      type: cfType,
      options,
      unit: cfType === 'number' && cfUnit.trim() ? cfUnit.trim() : undefined,
      visibleInTable: true,
      columnWidth: 88,
    });
    if (created) {
      setCfName('');
      setCfOptionsRaw('');
      setCfUnit('');
      pushToast(`カスタム項目「${created.name}」を追加しました`, 'success', true);
    }
  };

  return (
    <Modal.Root
      open={isOpen}
      onClose={() => setActiveModal('none')}
      size="xl"
      autoFocus={false}
    >
      <Modal.Content maxH="90dvh">
        <Modal.Header borderBottomWidth="1px" borderColor="border">
          <Modal.Title fontSize="sm">プロジェクト設定</Modal.Title>
        </Modal.Header>

        <Modal.Body py="4" overflowY="auto">
          <Tabs.Root defaultIndex={0} colorScheme="indigo">
            <Tabs.List mb="4">
              <Tabs.Tab index={0} fontSize="xs" fontWeight="semibold">
                基本・予実
              </Tabs.Tab>
              <Tabs.Tab index={1} fontSize="xs" fontWeight="semibold">
                カレンダー ({exceptions.length})
              </Tabs.Tab>
              <Tabs.Tab index={2} fontSize="xs" fontWeight="semibold">
                メンバー・休暇 ({currentProject.members.length})
              </Tabs.Tab>
              <Tabs.Tab index={3} fontSize="xs" fontWeight="semibold">
                カスタム項目 ({customFieldDefs.length})
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panels>
              {/* Tab 0: 基本・予実 */}
              <Tabs.Panel index={0} p="0">
                <VStack gap="5" align="stretch" fontSize="xs">
                  <VStack gap="3" align="stretch">
                    <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                      基本情報
                    </Text>
                    <Box>
                      <Text fontWeight="medium" color="fg.emphasized" mb="1">
                        プロジェクト名
                      </Text>
                      <Input
                        size="sm"
                        enterKeyHint="done"
                        fontSize={{ base: 'md', sm: 'sm' }}
                        value={currentProject.name}
                        onChange={(e) => updateProjectMeta({ name: e.target.value })}
                      />
                    </Box>
                    <Box>
                      <Text fontWeight="medium" color="fg.emphasized" mb="1">
                        説明
                      </Text>
                      <Textarea
                        rows={2}
                        size="sm"
                        fontSize={{ base: 'md', sm: 'xs' }}
                        value={currentProject.description}
                        onChange={(e) => updateProjectMeta({ description: e.target.value })}
                      />
                    </Box>
                  </VStack>

                  <VStack gap="2.5" align="stretch">
                    <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                      スケジュール自動連動
                    </Text>
                    <Checkbox
                      size="sm"
                      colorScheme="indigo"
                      checked={settings.autoSchedule}
                      onChange={(e) => updateProjectSettings({ autoSchedule: e.target.checked })}
                    >
                      依存関係に基づく自動スケジュール連動を有効にする
                    </Checkbox>
                    <Checkbox
                      size="sm"
                      colorScheme="indigo"
                      checked={settings.respectMemberLeaves !== false}
                      onChange={(e) =>
                        updateProjectSettings({ respectMemberLeaves: e.target.checked })
                      }
                    >
                      営業日計算・自動スケジュールにメンバー個別休暇を反映する
                    </Checkbox>
                  </VStack>

                  <VStack gap="2.5" align="stretch">
                    <Flex align="center" justify="space-between" wrap="wrap" gap="2">
                      <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                        予定基準線（ベースライン / 予実基準）
                      </Text>
                      {settings.baselineCapturedAt && (
                        <Badge size="sm" variant="subtle" colorScheme="indigo">
                          {settings.baselineLabel || '基準計画'} (
                          {new Date(settings.baselineCapturedAt).toLocaleDateString('ja-JP')})
                        </Badge>
                      )}
                    </Flex>
                    <HStack gap="2" flexWrap="wrap">
                      <Input
                        size="xs"
                        flex="1"
                        minW="140px"
                        enterKeyHint="done"
                        fontSize={{ base: 'md', sm: 'xs' }}
                        value={baselineLabel}
                        onChange={(e) => setBaselineLabel(e.target.value)}
                        placeholder={settings.baselineLabel || '基準線ラベル（例: 初回承認計画）'}
                      />
                      <Button
                        size="xs"
                        variant="subtle"
                        colorScheme="indigo"
                        flexShrink={0}
                        startIcon={<GitBranch size={13} />}
                        onClick={() => {
                          saveBaseline(baselineLabel || undefined);
                          setBaselineLabel('');
                          pushToast('現在のスケジュールを基準線として保存しました', 'success', true);
                        }}
                      >
                        基準線を記録
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        flexShrink={0}
                        onClick={() => {
                          clearBaseline();
                          pushToast('基準線をクリアしました', 'info', true);
                        }}
                      >
                        クリア
                      </Button>
                    </HStack>
                  </VStack>
                </VStack>
              </Tabs.Panel>

              {/* Tab 1: 細かなカレンダー */}
              <Tabs.Panel index={1} p="0">
                <VStack gap="5" align="stretch" fontSize="xs">
                  <VStack gap="3" align="stretch">
                    <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                      基本稼働曜日・祝日設定
                    </Text>
                    <HStack gap="1.5" flexWrap="wrap">
                      {WEEKDAY_LABELS.map(({ day, label }) => {
                        const active = settings.workdays.includes(day);
                        return (
                          <Button
                            key={day}
                            size="xs"
                            w="9"
                            h="8"
                            variant={active ? 'solid' : 'outline'}
                            colorScheme={active ? 'indigo' : undefined}
                            onClick={() => toggleWorkday(day)}
                          >
                            {label}
                          </Button>
                        );
                      })}
                    </HStack>

                    <Checkbox
                      size="sm"
                      colorScheme="indigo"
                      checked={settings.skipHolidays}
                      onChange={(e) => updateProjectSettings({ skipHolidays: e.target.checked })}
                    >
                      日本の国民の祝日（振替休日・国民の休日含む）を非稼働日にする
                    </Checkbox>
                    <Checkbox
                      size="sm"
                      colorScheme="indigo"
                      checked={settings.showWeekends}
                      onChange={(e) => updateProjectSettings({ showWeekends: e.target.checked })}
                    >
                      タイムラインに土日の背景網掛けを表示する
                    </Checkbox>
                  </VStack>

                  {/* 特別休業日・特別稼働日 */}
                  <VStack gap="2.5" align="stretch">
                    <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                      特別休業日・特別稼働日（年末年始・振替出勤等）
                    </Text>

                    <Box
                      as="form"
                      onSubmit={handleAddException}
                      p="3"
                      rounded="lg"
                      bg="bg.subtle"
                      borderWidth="1px"
                      borderColor="border.subtle"
                    >
                      <VStack gap="2" align="stretch">
                        <Grid templateColumns={{ base: '1fr', sm: '1fr 1fr 130px' }} gap="2">
                          <Box>
                            <Text fontSize="10px" color="fg.muted" mb="0.5">
                              開始日
                            </Text>
                            <Input
                              type="date"
                              size="xs"
                              bg="bg"
                              value={exStart}
                              onChange={(e) => {
                                setExStart(e.target.value);
                                if (e.target.value > exEnd) setExEnd(e.target.value);
                              }}
                            />
                          </Box>
                          <Box>
                            <Text fontSize="10px" color="fg.muted" mb="0.5">
                              終了日
                            </Text>
                            <Input
                              type="date"
                              size="xs"
                              bg="bg"
                              value={exEnd}
                              onChange={(e) => setExEnd(e.target.value)}
                            />
                          </Box>
                          <Box>
                            <Text fontSize="10px" color="fg.muted" mb="0.5">
                              区分
                            </Text>
                            <NativeSelect.Root
                              size="xs"
                              bg="bg"
                              value={exKind}
                              onChange={(e) =>
                                setExKind(e.target.value as CalendarException['kind'])
                              }
                            >
                              <NativeSelect.Option value="holiday">特別休業日</NativeSelect.Option>
                              <NativeSelect.Option value="workday">特別稼働日</NativeSelect.Option>
                            </NativeSelect.Root>
                          </Box>
                        </Grid>
                        <HStack gap="2">
                          <Input
                            size="xs"
                            flex="1"
                            minW="0"
                            bg="bg"
                            enterKeyHint="done"
                            fontSize={{ base: 'md', sm: 'xs' }}
                            value={exLabel}
                            onChange={(e) => setExLabel(e.target.value)}
                            placeholder="名称（例: 年末年始休暇 / 土曜振替出勤）"
                          />
                          <Button
                            type="submit"
                            size="xs"
                            colorScheme="indigo"
                            variant="solid"
                            flexShrink={0}
                            startIcon={<Plus size={13} />}
                          >
                            登録
                          </Button>
                        </HStack>
                      </VStack>
                    </Box>

                    {exceptions.length === 0 ? (
                      <Text color="fg.subtle" fontSize="11px">
                        登録された特別休業日・特別稼働日はありません
                      </Text>
                    ) : (
                      <VStack maxH="180px" overflowY="auto" gap="1.5" align="stretch">
                        {exceptions.map((ex) => (
                          <Flex
                            key={ex.date}
                            align="center"
                            justify="space-between"
                            px="2.5"
                            py="1.5"
                            rounded="md"
                            borderWidth="1px"
                            borderColor="border.subtle"
                          >
                            <HStack gap="2" minW="0">
                              <Text fontFamily="mono" fontSize="11px">
                                {ex.date}
                              </Text>
                              <Badge
                                size="sm"
                                variant="subtle"
                                colorScheme={ex.kind === 'holiday' ? 'amber' : 'emerald'}
                              >
                                {ex.kind === 'holiday' ? '休業' : '稼働'}
                              </Badge>
                              <Text truncated>{ex.label}</Text>
                            </HStack>
                            <IconButton
                              size="xs"
                              variant="ghost"
                              colorScheme="red"
                              aria-label="例外日を削除"
                              icon={<X size={13} />}
                              onClick={() => removeCalendarException(ex.date)}
                            />
                          </Flex>
                        ))}
                      </VStack>
                    )}
                  </VStack>
                </VStack>
              </Tabs.Panel>

              {/* Tab 2: メンバー & 個別休暇 */}
              <Tabs.Panel index={2} p="0">
                <VStack gap="5" align="stretch" fontSize="xs">
                  <VStack gap="2" align="stretch">
                    <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                      メンバー一覧
                    </Text>
                    <VStack gap="2" align="stretch">
                      {currentProject.members.map((m) => (
                        <Box
                          key={m.id}
                          p="2"
                          rounded="lg"
                          borderWidth="1px"
                          borderColor="border.subtle"
                        >
                          <HStack gap="2">
                            <Box
                              as="input"
                              type="color"
                              w="6"
                              h="6"
                              flexShrink={0}
                              cursor="pointer"
                              border="0"
                              bg="transparent"
                              value={m.color}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                updateMember(m.id, { color: e.target.value })
                              }
                            />
                            <Input
                              variant="plain"
                              size="xs"
                              flex="1"
                              minW="0"
                              fontSize={{ base: 'md', sm: 'xs' }}
                              value={m.name}
                              onChange={(e) => updateMember(m.id, { name: e.target.value })}
                            />
                            <Input
                              size="xs"
                              w="90px"
                              flexShrink={0}
                              bg="bg.subtle"
                              fontSize={{ base: 'md', sm: 'xs' }}
                              placeholder="役割..."
                              value={m.role ?? ''}
                              onChange={(e) =>
                                updateMember(m.id, { role: e.target.value || undefined })
                              }
                            />
                            <HStack gap="0.5" flexShrink={0} title="1日の稼働キャパシティ（時間）">
                              <Input
                                type="number"
                                min={1}
                                max={24}
                                step={0.5}
                                size="xs"
                                w="52px"
                                bg="bg.subtle"
                                fontFamily="mono"
                                textAlign="right"
                                fontSize={{ base: 'md', sm: 'xs' }}
                                value={m.dailyCapacityHours ?? 8}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v) && v > 0) {
                                    updateMember(m.id, { dailyCapacityHours: v });
                                  }
                                }}
                              />
                              <Text fontSize="10px" color="fg.muted">
                                h/日
                              </Text>
                            </HStack>
                            <IconButton
                              size="xs"
                              variant="ghost"
                              colorScheme="red"
                              aria-label="メンバーを削除"
                              icon={<Trash2 size={14} />}
                              onClick={() => removeMember(m.id)}
                            />
                          </HStack>

                          {/* 個別休暇一覧 */}
                          {m.leaves && m.leaves.length > 0 && (
                            <Flex wrap="wrap" gap="1.5" mt="2" pl="8">
                              {m.leaves.map((lv) => (
                                <Badge
                                  key={lv.id}
                                  size="sm"
                                  variant="subtle"
                                  colorScheme="amber"
                                  display="inline-flex"
                                  alignItems="center"
                                  gap="1"
                                >
                                  <CalendarOff size={10} />
                                  <Text fontFamily="mono" fontSize="10px">
                                    {lv.startDate === lv.endDate
                                      ? lv.startDate
                                      : `${lv.startDate}〜${lv.endDate}`}
                                  </Text>
                                  {lv.label && <Text fontSize="10px">({lv.label})</Text>}
                                  <Box
                                    as="button"
                                    type="button"
                                    cursor="pointer"
                                    ml="0.5"
                                    onClick={() => removeMemberLeave(m.id, lv.id)}
                                  >
                                    <X size={10} />
                                  </Box>
                                </Badge>
                              ))}
                            </Flex>
                          )}
                        </Box>
                      ))}
                    </VStack>

                    <HStack as="form" onSubmit={handleAddMember} gap="2" pt="1">
                      <Box
                        as="input"
                        type="color"
                        w="7"
                        h="7"
                        flexShrink={0}
                        cursor="pointer"
                        border="0"
                        bg="transparent"
                        value={newMemberColor}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setNewMemberColor(e.target.value)
                        }
                      />
                      <Input
                        size="sm"
                        flex="1"
                        minW="0"
                        enterKeyHint="done"
                        fontSize={{ base: 'md', sm: 'xs' }}
                        value={newMemberName}
                        onChange={(e) => setNewMemberName(e.target.value)}
                        placeholder="新しいメンバー名..."
                      />
                      <Button
                        type="submit"
                        size="sm"
                        colorScheme="indigo"
                        variant="solid"
                        flexShrink={0}
                        startIcon={<Plus size={14} />}
                      >
                        追加
                      </Button>
                    </HStack>
                  </VStack>

                  {/* 個別休暇追加フォーム */}
                  {currentProject.members.length > 0 && (
                    <Box
                      as="form"
                      onSubmit={handleAddLeave}
                      p="3"
                      rounded="lg"
                      bg="bg.subtle"
                      borderWidth="1px"
                      borderColor="border.subtle"
                    >
                      <Text fontSize="11px" fontWeight="bold" color="fg.muted" mb="2">
                        メンバー個別休暇を登録
                      </Text>
                      <VStack gap="2" align="stretch">
                        <Grid templateColumns={{ base: '1fr', sm: '1fr 1fr 1fr' }} gap="2">
                          <NativeSelect.Root
                            size="xs"
                            bg="bg"
                            value={activeLeaveMemberId}
                            onChange={(e) => setLeaveMemberId(e.target.value)}
                          >
                            {currentProject.members.map((m) => (
                              <NativeSelect.Option key={m.id} value={m.id}>
                                {m.name}
                              </NativeSelect.Option>
                            ))}
                          </NativeSelect.Root>
                          <Input
                            type="date"
                            size="xs"
                            bg="bg"
                            value={leaveStart}
                            onChange={(e) => {
                              setLeaveStart(e.target.value);
                              if (e.target.value > leaveEnd) setLeaveEnd(e.target.value);
                            }}
                          />
                          <Input
                            type="date"
                            size="xs"
                            bg="bg"
                            value={leaveEnd}
                            onChange={(e) => setLeaveEnd(e.target.value)}
                          />
                        </Grid>
                        <HStack gap="2">
                          <Input
                            size="xs"
                            flex="1"
                            minW="0"
                            bg="bg"
                            enterKeyHint="done"
                            fontSize={{ base: 'md', sm: 'xs' }}
                            value={leaveLabel}
                            onChange={(e) => setLeaveLabel(e.target.value)}
                            placeholder="理由・メモ（例: 有給休暇 / 夏季休暇）"
                          />
                          <Button
                            type="submit"
                            size="xs"
                            colorScheme="amber"
                            variant="solid"
                            flexShrink={0}
                            startIcon={<CalendarOff size={13} />}
                          >
                            休暇登録
                          </Button>
                        </HStack>
                      </VStack>
                    </Box>
                  )}
                </VStack>
              </Tabs.Panel>

              {/* Tab 3: カスタム項目スキーマ (M5) */}
              <Tabs.Panel index={3} p="0">
                <VStack gap="5" align="stretch" fontSize="xs">
                  <VStack gap="2" align="stretch">
                    <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                      定義済みカスタム項目 ({customFieldDefs.length})
                    </Text>

                    {customFieldDefs.length === 0 ? (
                      <Text color="fg.subtle" fontSize="11px">
                        まだカスタム項目がありません。下のフォームから「優先度」「工程区分」「工数」などを自由に追加できます。
                      </Text>
                    ) : (
                      <VStack gap="2" align="stretch">
                        {customFieldDefs.map((def) => (
                          <Box
                            key={def.id}
                            p="2.5"
                            rounded="lg"
                            borderWidth="1px"
                            borderColor="border.subtle"
                          >
                            <Flex align="center" justify="space-between" gap="2" wrap="wrap">
                              <HStack gap="2" flex="1" minW="0">
                                <Tag size={13} color="#6366f1" style={{ flexShrink: 0 }} />
                                <Input
                                  variant="plain"
                                  size="xs"
                                  flex="1"
                                  minW="0"
                                  fontWeight="semibold"
                                  fontSize={{ base: 'md', sm: 'xs' }}
                                  value={def.name}
                                  onChange={(e) =>
                                    updateCustomFieldDef(def.id, { name: e.target.value })
                                  }
                                />
                                <Badge size="sm" variant="subtle">
                                  {def.type}
                                </Badge>
                              </HStack>

                              <HStack gap="2" flexShrink={0}>
                                <Checkbox
                                  size="sm"
                                  colorScheme="indigo"
                                  checked={def.visibleInTable}
                                  onChange={(e) =>
                                    updateCustomFieldDef(def.id, {
                                      visibleInTable: e.target.checked,
                                    })
                                  }
                                >
                                  <Text fontSize="11px">表に表示</Text>
                                </Checkbox>
                                <IconButton
                                  size="xs"
                                  variant="ghost"
                                  colorScheme="red"
                                  aria-label="カスタム項目を削除"
                                  icon={<Trash2 size={13} />}
                                  onClick={() => deleteCustomFieldDef(def.id)}
                                />
                              </HStack>
                            </Flex>

                            {def.options && def.options.length > 0 && (
                              <Flex wrap="wrap" gap="1.5" mt="2">
                                {def.options.map((opt) => (
                                  <Badge
                                    key={opt.id}
                                    size="sm"
                                    variant="subtle"
                                    display="inline-flex"
                                    alignItems="center"
                                    gap="1"
                                  >
                                    <Box
                                      w="2"
                                      h="2"
                                      rounded="full"
                                      style={{ backgroundColor: opt.color }}
                                    />
                                    <Text fontSize="10px">{opt.label}</Text>
                                  </Badge>
                                ))}
                              </Flex>
                            )}
                          </Box>
                        ))}
                      </VStack>
                    )}
                  </VStack>

                  {/* 新規カスタム項目追加フォーム */}
                  <Box
                    as="form"
                    onSubmit={handleAddCustomField}
                    p="3"
                    rounded="lg"
                    bg="bg.subtle"
                    borderWidth="1px"
                    borderColor="border.subtle"
                  >
                    <Text fontSize="11px" fontWeight="bold" color="fg.muted" mb="2">
                      新しいカスタム項目を追加
                    </Text>
                    <VStack gap="2" align="stretch">
                      <Grid templateColumns={{ base: '1fr', sm: '1fr 140px' }} gap="2">
                        <Input
                          size="xs"
                          bg="bg"
                          minW="0"
                          enterKeyHint="done"
                          fontSize={{ base: 'md', sm: 'xs' }}
                          value={cfName}
                          onChange={(e) => setCfName(e.target.value)}
                          placeholder="項目名（例: 優先度 / カテゴリ / リスク）"
                        />
                        <NativeSelect.Root
                          size="xs"
                          bg="bg"
                          value={cfType}
                          onChange={(e) => setCfType(e.target.value as CustomFieldType)}
                        >
                          <NativeSelect.Option value="select">単一選択 (色分け対応)</NativeSelect.Option>
                          <NativeSelect.Option value="multi_select">複数選択</NativeSelect.Option>
                          <NativeSelect.Option value="text">テキスト</NativeSelect.Option>
                          <NativeSelect.Option value="number">数値</NativeSelect.Option>
                          <NativeSelect.Option value="date">日付</NativeSelect.Option>
                          <NativeSelect.Option value="checkbox">チェックボックス</NativeSelect.Option>
                        </NativeSelect.Root>
                      </Grid>

                      {(cfType === 'select' || cfType === 'multi_select') && (
                        <Input
                          size="xs"
                          bg="bg"
                          enterKeyHint="done"
                          fontSize={{ base: 'md', sm: 'xs' }}
                          value={cfOptionsRaw}
                          onChange={(e) => setCfOptionsRaw(e.target.value)}
                          placeholder="選択肢をカンマ区切りで入力（例: 高, 中, 低）"
                        />
                      )}

                      {cfType === 'number' && (
                        <Input
                          size="xs"
                          bg="bg"
                          enterKeyHint="done"
                          fontSize={{ base: 'md', sm: 'xs' }}
                          value={cfUnit}
                          onChange={(e) => setCfUnit(e.target.value)}
                          placeholder="単位（任意: 人日 / h / pt など）"
                        />
                      )}

                      <Flex justify="flex-end">
                        <Button
                          type="submit"
                          size="xs"
                          colorScheme="indigo"
                          variant="solid"
                          flexShrink={0}
                          startIcon={<Plus size={13} />}
                        >
                          項目を追加
                        </Button>
                      </Flex>
                    </VStack>
                  </Box>
                </VStack>
              </Tabs.Panel>
            </Tabs.Panels>
          </Tabs.Root>
        </Modal.Body>

        <Modal.Footer borderTopWidth="1px" borderColor="border" bg="bg.subtle">
          <Button size="sm" variant="solid" onClick={() => setActiveModal('none')}>
            閉じる
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
};
