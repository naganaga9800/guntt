import React, { useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  HStack,
  IconButton,
  Input,
  Modal,
  Text,
  Textarea,
  VStack,
} from '@yamada-ui/react';
import { GitBranch, Plus, Trash2 } from 'lucide-react';
import { TASK_COLORS } from '../../domain/types';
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
  const addMember = useProjectStore((s) => s.addMember);
  const updateMember = useProjectStore((s) => s.updateMember);
  const removeMember = useProjectStore((s) => s.removeMember);
  const saveBaseline = useProjectStore((s) => s.saveBaseline);
  const clearBaseline = useProjectStore((s) => s.clearBaseline);

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberColor, setNewMemberColor] = useState<string>(TASK_COLORS[0]);

  const isOpen = activeModal === 'settings' && Boolean(currentProject);
  if (!isOpen || !currentProject) return null;

  const { settings } = currentProject;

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
          <VStack gap="6" align="stretch" fontSize="xs">
            {/* Basic Info */}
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

            {/* Calendar & Schedule */}
            <VStack gap="3" align="stretch">
              <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                稼働日・スケジュール設定
              </Text>
              <Box>
                <Text fontWeight="medium" color="fg.emphasized" mb="1.5">
                  稼働曜日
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
              </Box>

              <VStack gap="2" pt="1" align="stretch">
                <Checkbox
                  size="sm"
                  colorScheme="indigo"
                  checked={settings.skipHolidays}
                  onChange={(e) => updateProjectSettings({ skipHolidays: e.target.checked })}
                >
                  日本の国民の祝日を非稼働日として表示・営業日計算から除外する
                </Checkbox>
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
                  checked={settings.showWeekends}
                  onChange={(e) => updateProjectSettings({ showWeekends: e.target.checked })}
                >
                  タイムラインに土日の背景網掛けを表示する
                </Checkbox>
              </VStack>
            </VStack>

            {/* Baseline */}
            <VStack gap="2" align="stretch">
              <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                予定基準線（ベースライン）
              </Text>
              <HStack gap="2" flexWrap="wrap">
                <Button
                  size="xs"
                  variant="subtle"
                  colorScheme="indigo"
                  startIcon={<GitBranch size={13} />}
                  onClick={() => {
                    saveBaseline();
                    pushToast('現在のスケジュールを基準線として保存しました', 'success', true);
                  }}
                >
                  現在の日程を基準線に記録
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    clearBaseline();
                    pushToast('基準線をクリアしました', 'info', true);
                  }}
                >
                  基準線をクリア
                </Button>
              </HStack>
            </VStack>

            {/* Members */}
            <VStack gap="2.5" align="stretch">
              <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" color="fg.muted">
                メンバー管理 ({currentProject.members.length})
              </Text>
              <VStack gap="1.5" align="stretch">
                {currentProject.members.map((m) => (
                  <HStack
                    key={m.id}
                    gap="2"
                    p="1.5"
                    rounded="lg"
                    borderWidth="1px"
                    borderColor="border.subtle"
                  >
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
                    <IconButton
                      size="xs"
                      variant="ghost"
                      colorScheme="red"
                      aria-label="メンバーを削除"
                      icon={<Trash2 size={14} />}
                      onClick={() => removeMember(m.id)}
                    />
                  </HStack>
                ))}
              </VStack>

              <HStack as="form" onSubmit={handleAddMember} gap="2">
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
          </VStack>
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
