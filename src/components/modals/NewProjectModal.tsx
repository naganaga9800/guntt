import React, { useState } from 'react';
import {
  Box,
  Button,
  Grid,
  HStack,
  Input,
  Modal,
  Text,
  Textarea,
  VStack,
} from '@yamada-ui/react';
import { FolderPlus } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { createSampleProject } from '../../domain/sampleData';
import { generateId } from '../../domain/id';

export const NewProjectModal: React.FC = () => {
  const activeModal = useUiStore((s) => s.activeModal);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const pushToast = useUiStore((s) => s.pushToast);

  const createProject = useProjectStore((s) => s.createProject);
  const importSnapshot = useProjectStore((s) => s.importSnapshot);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState<'starter' | 'empty' | 'sample'>('starter');
  const [submitting, setSubmitting] = useState(false);

  const isOpen = activeModal === 'newProject';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = name.trim() || '新規プロジェクト';
    setSubmitting(true);

    try {
      if (template === 'sample') {
        const sample = createSampleProject();
        const newId = generateId('proj');
        sample.project.id = newId;
        sample.project.name = trimmed;
        if (description.trim()) sample.project.description = description.trim();
        sample.tasks = sample.tasks.map((t) => ({ ...t, projectId: newId }));
        sample.dependencies = sample.dependencies.map((d) => ({ ...d, projectId: newId }));
        await importSnapshot(sample);
      } else {
        await createProject(trimmed, description, template === 'starter');
      }

      pushToast(`プロジェクト「${trimmed}」を作成しました`, 'success');
      setName('');
      setDescription('');
      setActiveModal('none');
    } catch (err) {
      console.error('Failed to create project:', err);
      pushToast('プロジェクトの作成に失敗しました', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal.Root
      open={isOpen}
      onClose={() => setActiveModal('none')}
      size="md"
      autoFocus={false}
    >
      <Modal.Content maxH="90dvh">
        <Modal.Header borderBottomWidth="1px" borderColor="border">
          <HStack gap="2">
            <FolderPlus size={16} color="#4f46e5" />
            <Modal.Title fontSize="sm">新規プロジェクト作成</Modal.Title>
          </HStack>
        </Modal.Header>

        <Box as="form" id="new-project-form" onSubmit={(e) => void handleSubmit(e)}>
          <Modal.Body py="4" overflowY="auto">
            <VStack gap="4" align="stretch" fontSize="xs">
              <Box>
                <Text fontWeight="semibold" color="fg.emphasized" mb="1">
                  プロジェクト名
                </Text>
                <Input
                  size="sm"
                  required
                  enterKeyHint="done"
                  fontSize={{ base: 'md', sm: 'sm' }}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例: 2027年Q1 新製品ローンチ計画"
                />
              </Box>

              <Box>
                <Text fontWeight="semibold" color="fg.emphasized" mb="1">
                  概要（任意）
                </Text>
                <Textarea
                  rows={2}
                  size="sm"
                  fontSize={{ base: 'md', sm: 'xs' }}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="目的やスコープのメモ..."
                />
              </Box>

              <Box>
                <Text fontWeight="semibold" color="fg.emphasized" mb="1.5">
                  初期構成
                </Text>
                <Grid templateColumns="repeat(3, 1fr)" gap="2">
                  {[
                    { id: 'starter', label: 'シンプル', desc: '基本タスク2件' },
                    { id: 'sample', label: 'フルサンプル', desc: 'WBS・依存関係付' },
                    { id: 'empty', label: '空から開始', desc: 'タスク 0件' },
                  ].map((opt) => {
                    const active = template === opt.id;
                    return (
                      <Button
                        key={opt.id}
                        type="button"
                        h="auto"
                        p="2.5"
                        variant={active ? 'subtle' : 'outline'}
                        colorScheme={active ? 'indigo' : undefined}
                        flexDirection="column"
                        alignItems="flex-start"
                        gap="0.5"
                        onClick={() => setTemplate(opt.id as 'starter' | 'empty' | 'sample')}
                      >
                        <Text fontSize="xs" fontWeight="semibold">
                          {opt.label}
                        </Text>
                        <Text fontSize="10px" opacity={0.75} fontWeight="normal">
                          {opt.desc}
                        </Text>
                      </Button>
                    );
                  })}
                </Grid>
              </Box>
            </VStack>
          </Modal.Body>

          <Modal.Footer borderTopWidth="1px" borderColor="border" bg="bg.subtle">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setActiveModal('none')}
            >
              キャンセル
            </Button>
            <Button
              type="submit"
              size="sm"
              colorScheme="indigo"
              variant="solid"
              loading={submitting}
            >
              作成する
            </Button>
          </Modal.Footer>
        </Box>
      </Modal.Content>
    </Modal.Root>
  );
};
