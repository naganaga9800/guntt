import React from 'react';
import {
  Badge,
  Box,
  Button,
  Center,
  Flex,
  HStack,
  IconButton,
  Menu,
  SegmentedControl,
  Separator,
  Text,
  Tooltip,
  useColorMode,
} from '@yamada-ui/react';
import {
  BarChart3,
  CalendarDays,
  Check,
  ChevronDown,
  Download,
  FolderPlus,
  GanttChart,
  GitBranch,
  HelpCircle,
  Kanban,
  Moon,
  Plus,
  Redo2,
  Settings,
  Sun,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { ViewMode } from '../../domain/types';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

const VIEW_TABS: Array<{ value: ViewMode; label: string; icon: React.ReactNode }> = [
  { value: 'gantt', label: 'ガント', icon: <GanttChart size={13} /> },
  { value: 'kanban', label: 'カンバン', icon: <Kanban size={13} /> },
  { value: 'summary', label: '集計', icon: <BarChart3 size={13} /> },
  { value: 'calendar', label: 'カレンダー', icon: <CalendarDays size={13} /> },
];

export const TopBar: React.FC = () => {
  const projects = useProjectStore((s) => s.projects);
  const currentProject = useProjectStore((s) => s.currentProject);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const historyPastCount = useProjectStore((s) => s.historyPast.length);
  const historyFutureCount = useProjectStore((s) => s.historyFuture.length);
  const switchProject = useProjectStore((s) => s.switchProject);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const saveBaseline = useProjectStore((s) => s.saveBaseline);

  const viewMode = useUiStore((s) => s.viewMode);
  const setViewMode = useUiStore((s) => s.setViewMode);
  const showBaseline = useUiStore((s) => s.showBaseline);
  const toggleBaseline = useUiStore((s) => s.toggleBaseline);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const pushToast = useUiStore((s) => s.pushToast);

  const { colorMode, toggleColorMode } = useColorMode();

  const handleDeleteProject = async (e: React.MouseEvent, projectId: string, name: string) => {
    e.stopPropagation();
    if (!window.confirm(`プロジェクト「${name}」を削除しますか？（元に戻せません）`)) return;
    await deleteProject(projectId);
    pushToast(`「${name}」を削除しました`, 'info');
  };

  return (
    <Box
      as="header"
      flexShrink={0}
      borderBottomWidth="1px"
      borderColor="border"
      bg="bg"
      userSelect="none"
      zIndex={30}
    >
      <Flex
        h="12"
        align="center"
        justify="space-between"
        gap="2"
        px="3"
      >
      {/* Left: Brand & Project Switcher */}
      <HStack gap="2" minW="0">
        <HStack gap="2" flexShrink={0}>
          <Center w="7" h="7" rounded="lg" bg="indigo.600" shadow="sm">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
              <rect x="3" y="5" width="10" height="3.2" rx="1.6" fill="white" />
              <rect x="7" y="10.4" width="14" height="3.2" rx="1.6" fill="#c7d2fe" />
              <rect x="11" y="15.8" width="9" height="3.2" rx="1.6" fill="#6ee7b7" />
            </svg>
          </Center>
          <Text
            fontWeight="bold"
            fontSize="sm"
            letterSpacing="tight"
            display={{ base: 'none', sm: 'inline' }}
          >
            Guntt
          </Text>
        </HStack>

        <Text color="fg.subtle" display={{ base: 'none', sm: 'inline' }}>
          /
        </Text>

        {/* Project Menu */}
        <Menu.Root>
          <Menu.Trigger>
            <Button
              variant="ghost"
              size="sm"
              px="2"
              maxW={{ base: '150px', sm: '280px' }}
              endIcon={<ChevronDown size={14} />}
              fontWeight="semibold"
              fontSize={{ base: 'xs', sm: 'sm' }}
            >
              <Text truncated>{currentProject?.name ?? '読み込み中...'}</Text>
            </Button>
          </Menu.Trigger>
          <Menu.Content minW="270px" zIndex={60}>
            <Menu.Header fontSize="xs" fontWeight="semibold" color="fg.muted" px="2.5" py="1.5">
              プロジェクト切替 ({projects.length})
            </Menu.Header>
            <Box maxH="240px" overflowY="auto">
              {projects.map((p) => {
                const isCurrent = p.id === currentProject?.id;
                return (
                  <Menu.Item
                    key={p.id}
                    value={p.id}
                    onClick={() => void switchProject(p.id)}
                    justifyContent="space-between"
                    bg={isCurrent ? 'indigo.subtle' : undefined}
                    color={isCurrent ? 'indigo.fg' : undefined}
                    fontWeight={isCurrent ? 'semibold' : 'normal'}
                  >
                    <HStack gap="2" minW="0" flex="1">
                      <Box opacity={isCurrent ? 1 : 0} flexShrink={0}>
                        <Check size={14} />
                      </Box>
                      <Text truncated fontSize="sm">
                        {p.name}
                      </Text>
                    </HStack>
                    {projects.length > 1 && (
                      <IconButton
                        size="xs"
                        variant="ghost"
                        colorScheme="red"
                        aria-label="プロジェクトを削除"
                        icon={<Trash2 size={13} />}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => void handleDeleteProject(e, p.id, p.name)}
                      />
                    )}
                  </Menu.Item>
                );
              })}
            </Box>
            <Menu.Separator />
            <Menu.Item
              value="__new_project__"
              color="indigo.fg"
              fontWeight="medium"
              onClick={() => setActiveModal('newProject')}
            >
              <HStack gap="2">
                <FolderPlus size={15} />
                <Text fontSize="sm">新規プロジェクトを作成</Text>
              </HStack>
            </Menu.Item>
          </Menu.Content>
        </Menu.Root>

        {/* Save Status Badge */}
        <Badge
          display={{ base: 'none', xl: 'inline-flex' }}
          size="sm"
          variant="subtle"
          fullRounded
          colorScheme={
            saveStatus === 'saved'
              ? 'emerald'
              : saveStatus === 'saving'
                ? 'amber'
                : 'red'
          }
        >
          {saveStatus === 'saved' ? '保存済' : saveStatus === 'saving' ? '保存中' : '保存エラー'}
        </Badge>
      </HStack>

      {/* Center: Multi-View Switcher (Desktop) */}
      <Box display={{ base: 'none', md: 'block' }} flexShrink={0}>
        <SegmentedControl.Root
          size="sm"
          value={viewMode}
          onChange={(v) => setViewMode(v as ViewMode)}
        >
          {VIEW_TABS.map((tab) => (
            <SegmentedControl.Item key={tab.value} value={tab.value} px="2.5">
              <HStack gap="1">
                {tab.icon}
                <Text fontSize="xs">{tab.label}</Text>
              </HStack>
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
      </Box>

      {/* Right: Actions */}
      <HStack gap="1">
        {/* Undo / Redo */}
        <HStack gap="0.5">
          <Tooltip content={`元に戻す (Ctrl+Z) [${historyPastCount}]`}>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="元に戻す"
              disabled={historyPastCount === 0}
              onClick={() => {
                if (undo()) pushToast('操作を元に戻しました', 'info');
              }}
              icon={<Undo2 size={15} />}
            />
          </Tooltip>
          <Tooltip content={`やり直す (Ctrl+Y) [${historyFutureCount}]`}>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="やり直す"
              disabled={historyFutureCount === 0}
              onClick={() => {
                if (redo()) pushToast('操作をやり直しました', 'info');
              }}
              icon={<Redo2 size={15} />}
            />
          </Tooltip>
        </HStack>

        <Separator orientation="vertical" h="5" mx="1" />

        {/* Baseline quick toggle */}
        <Tooltip content="基準線（ベースライン）比較の表示切替">
          <Button
            display={{ base: 'none', lg: 'inline-flex' }}
            size="xs"
            variant={showBaseline ? 'subtle' : 'ghost'}
            colorScheme={showBaseline ? 'indigo' : undefined}
            startIcon={<GitBranch size={13} />}
            onClick={() => {
              if (!showBaseline) {
                const hasAny = useProjectStore
                  .getState()
                  .tasks.some((t) => Boolean(t.baselineStartDate));
                if (!hasAny) {
                  saveBaseline();
                  pushToast('現在のスケジュールを基準線（ベースライン）として記録しました', 'success', true);
                }
              }
              toggleBaseline();
            }}
          >
            基準線
          </Button>
        </Tooltip>

        {/* Import / Export */}
        <Tooltip content="JSON / CSV 入出力・PNG / PDF 出力">
          <Button
            size="xs"
            variant="ghost"
            px={{ base: '1.5', sm: '2.5' }}
            startIcon={<Download size={14} />}
            onClick={() => setActiveModal('io')}
          >
            <Text display={{ base: 'none', sm: 'inline' }}>入出力</Text>
          </Button>
        </Tooltip>

        {/* Settings */}
        <Tooltip content="プロジェクト・メンバー・稼働日設定">
          <IconButton
            size="xs"
            variant="ghost"
            aria-label="プロジェクト設定"
            onClick={() => setActiveModal('settings')}
            icon={<Settings size={15} />}
          />
        </Tooltip>

        {/* New project */}
        <Tooltip content="新規プロジェクト作成">
          <IconButton
            display={{ base: 'none', sm: 'inline-flex' }}
            size="xs"
            variant="ghost"
            aria-label="新規プロジェクト作成"
            onClick={() => setActiveModal('newProject')}
            icon={<Plus size={15} />}
          />
        </Tooltip>

        {/* Shortcuts */}
        <Tooltip content="キーボードショートカット・操作ガイド (?)">
          <IconButton
            size="xs"
            variant="ghost"
            aria-label="操作ガイド"
            onClick={() => setActiveModal('shortcuts')}
            icon={<HelpCircle size={15} />}
          />
        </Tooltip>

        {/* Color Mode Toggle */}
        <Tooltip content={colorMode === 'dark' ? 'ライトモードへ切替' : 'ダークモードへ切替'}>
          <IconButton
            size="xs"
            variant="ghost"
            aria-label="テーマ切替"
            onClick={toggleColorMode}
            icon={colorMode === 'dark' ? <Sun size={15} color="#fbbf24" /> : <Moon size={15} />}
          />
        </Tooltip>
      </HStack>
      </Flex>

      {/* Mobile Multi-View Switcher Strip */}
      <Box
        display={{ base: 'block', md: 'none' }}
        px="2.5"
        pb="1.5"
      >
        <SegmentedControl.Root
          w="full"
          size="sm"
          value={viewMode}
          onChange={(v) => setViewMode(v as ViewMode)}
        >
          {VIEW_TABS.map((tab) => (
            <SegmentedControl.Item key={tab.value} value={tab.value} flex="1" px="1">
              <HStack gap="1" justify="center">
                {tab.icon}
                <Text fontSize="11px">{tab.label}</Text>
              </HStack>
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
      </Box>
    </Box>
  );
};
