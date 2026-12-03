import React, { useRef, useState } from 'react';
import {
  Box,
  Button,
  Grid,
  HStack,
  Modal,
  Tabs,
  Text,
  VStack,
} from '@yamada-ui/react';
import {
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  Printer,
  Upload,
} from 'lucide-react';
import type { ComputedTaskRow } from '../../domain/types';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import {
  parseProjectFromJson,
  serializeProjectToJson,
  triggerFileDownload,
} from '../../persistence/jsonIO';
import { parseProjectFromCsv, serializeProjectToCsv } from '../../persistence/csvIO';
import {
  exportGanttAsPdfPrint,
  exportGanttAsPng,
  exportGanttAsSvg,
} from '../../persistence/exportRenderer';

interface ImportExportModalProps {
  rows: ComputedTaskRow[];
  criticalDependencyIds: Set<string>;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  rows,
  criticalDependencyIds,
}) => {
  const activeModal = useUiStore((s) => s.activeModal);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const zoomLevel = useUiStore((s) => s.zoomLevel);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const showDependencies = useUiStore((s) => s.showDependencies);
  const showProgressLine = useUiStore((s) => s.showProgressLine);
  const progressLineDate = useUiStore((s) => s.progressLineDate);
  const pushToast = useUiStore((s) => s.pushToast);

  const currentProject = useProjectStore((s) => s.currentProject);
  const tasks = useProjectStore((s) => s.tasks);
  const dependencies = useProjectStore((s) => s.dependencies);
  const importSnapshot = useProjectStore((s) => s.importSnapshot);

  const [busy, setBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isOpen = activeModal === 'io' && Boolean(currentProject);
  if (!isOpen || !currentProject) return null;

  const snapshot = { project: currentProject, tasks, dependencies };
  const safeName = currentProject.name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'guntt-project';

  const renderOpts = {
    project: currentProject,
    rows,
    dependencies,
    criticalDependencyIds,
    zoom: zoomLevel,
    showCriticalPath,
    showDependencies,
    showProgressLine,
    progressLineDate,
  };

  const handleExportJson = () => {
    const json = serializeProjectToJson(snapshot);
    triggerFileDownload(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `${safeName}.json`
    );
    pushToast('JSON バックアップを出力しました', 'success');
  };

  const handleExportCsv = () => {
    const csv = serializeProjectToCsv(snapshot);
    triggerFileDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `${safeName}.csv`
    );
    pushToast('CSV (Excel互換) を出力しました', 'success');
  };

  const handleExportPng = async () => {
    setBusy(true);
    try {
      await exportGanttAsPng(renderOpts);
      pushToast('高解像度 PNG 画像を出力しました', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'PNG出力に失敗しました', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportSvg = () => {
    exportGanttAsSvg(renderOpts);
    pushToast('ベクター SVG 画像を出力しました', 'success');
  };

  const handleExportPdf = () => {
    try {
      exportGanttAsPdfPrint(renderOpts);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'PDF印刷を開けませんでした', 'error');
    }
  };

  const handleImportFile = async (file: File) => {
    setImportError(null);
    setBusy(true);
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const imported = lower.endsWith('.json')
        ? parseProjectFromJson(text)
        : parseProjectFromCsv(text, file.name.replace(/\.[^.]+$/, ''));

      await importSnapshot(imported);
      pushToast(
        `「${imported.project.name}」(${imported.tasks.length}タスク) をインポートしました`,
        'success'
      );
      setActiveModal('none');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'ファイルの読み込みに失敗しました');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal.Root
      open={isOpen}
      onClose={() => setActiveModal('none')}
      size="lg"
      autoFocus={false}
    >
      <Modal.Content maxH="90dvh">
        <Modal.Header borderBottomWidth="1px" borderColor="border">
          <Modal.Title fontSize="sm">インポート / エクスポート</Modal.Title>
        </Modal.Header>

        <Modal.Body py="4" overflowY="auto">
          <Tabs.Root defaultIndex={0} colorScheme="indigo">
            <Tabs.List mb="4">
              <Tabs.Tab index={0} fontSize="xs" fontWeight="semibold">
                エクスポート（書き出し）
              </Tabs.Tab>
              <Tabs.Tab index={1} fontSize="xs" fontWeight="semibold">
                インポート（読み込み）
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panels>
              <Tabs.Panel index={0} p="0">
                <VStack gap="5" align="stretch">
                  <Box>
                    <Text
                      fontSize="11px"
                      fontWeight="bold"
                      textTransform="uppercase"
                      color="fg.muted"
                      mb="2"
                    >
                      画像・PDF 出力（スクロール外も含め全域を見切れなしで描画）
                    </Text>
                    <Grid templateColumns="repeat(3, 1fr)" gap="2">
                      <Button
                        h="auto"
                        py="3"
                        variant="outline"
                        flexDirection="column"
                        gap="1.5"
                        disabled={busy}
                        onClick={() => void handleExportPng()}
                      >
                        <FileImage size={20} color="#4f46e5" />
                        <Text fontSize="xs" fontWeight="semibold">
                          PNG 画像
                        </Text>
                        <Text fontSize="10px" color="fg.muted" fontWeight="normal">
                          高解像度
                        </Text>
                      </Button>

                      <Button
                        h="auto"
                        py="3"
                        variant="outline"
                        flexDirection="column"
                        gap="1.5"
                        disabled={busy}
                        onClick={handleExportPdf}
                      >
                        <Printer size={20} color="#e11d48" />
                        <Text fontSize="xs" fontWeight="semibold">
                          PDF / 印刷
                        </Text>
                        <Text fontSize="10px" color="fg.muted" fontWeight="normal">
                          A3横向き最適
                        </Text>
                      </Button>

                      <Button
                        h="auto"
                        py="3"
                        variant="outline"
                        flexDirection="column"
                        gap="1.5"
                        disabled={busy}
                        onClick={handleExportSvg}
                      >
                        <FileCode2 size={20} color="#059669" />
                        <Text fontSize="xs" fontWeight="semibold">
                          SVG 出力
                        </Text>
                        <Text fontSize="10px" color="fg.muted" fontWeight="normal">
                          拡大劣化なし
                        </Text>
                      </Button>
                    </Grid>
                  </Box>

                  <Box>
                    <Text
                      fontSize="11px"
                      fontWeight="bold"
                      textTransform="uppercase"
                      color="fg.muted"
                      mb="2"
                    >
                      データ出力（共有・バックアップ・Excel連携）
                    </Text>
                    <Grid templateColumns={{ base: '1fr', sm: 'repeat(2, 1fr)' }} gap="2">
                      <Button
                        h="auto"
                        p="3"
                        variant="outline"
                        justifyContent="flex-start"
                        onClick={handleExportJson}
                      >
                        <HStack gap="3">
                          <FileJson size={20} color="#f59e0b" style={{ flexShrink: 0 }} />
                          <Box textAlign="left">
                            <Text fontSize="xs" fontWeight="semibold">
                              JSON 完全バックアップ
                            </Text>
                            <Text fontSize="10px" color="fg.muted" fontWeight="normal">
                              全設定・依存関係を完全保持
                            </Text>
                          </Box>
                        </HStack>
                      </Button>

                      <Button
                        h="auto"
                        p="3"
                        variant="outline"
                        justifyContent="flex-start"
                        onClick={handleExportCsv}
                      >
                        <HStack gap="3">
                          <FileSpreadsheet size={20} color="#059669" style={{ flexShrink: 0 }} />
                          <Box textAlign="left">
                            <Text fontSize="xs" fontWeight="semibold">
                              CSV (Excel互換)
                            </Text>
                            <Text fontSize="10px" color="fg.muted" fontWeight="normal">
                              BOM付 UTF-8・WBS階層付
                            </Text>
                          </Box>
                        </HStack>
                      </Button>
                    </Grid>
                  </Box>
                </VStack>
              </Tabs.Panel>

              <Tabs.Panel index={1} p="0">
                <VStack gap="4" align="stretch">
                  <Box
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files[0];
                      if (f) void handleImportFile(f);
                    }}
                    borderWidth="2px"
                    borderStyle="dashed"
                    borderColor="border.emphasized"
                    _hover={{ borderColor: 'indigo.500' }}
                    rounded="xl"
                    p="8"
                    textAlign="center"
                    cursor="pointer"
                    bg="bg.subtle"
                    transition="border-color 0.15s"
                  >
                    <Box display="inline-flex" mb="2" color="indigo.500">
                      <Upload size={32} />
                    </Box>
                    <Text fontSize="sm" fontWeight="semibold">
                      JSON または CSV ファイルをドロップ / クリックして選択
                    </Text>
                    <Text fontSize="xs" color="fg.muted" mt="1">
                      新しいプロジェクトとして安全にインポートされます（既存データは上書きされません）
                    </Text>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,.csv,application/json,text/csv"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleImportFile(f);
                        e.target.value = '';
                      }}
                    />
                  </Box>

                  {importError && (
                    <Box
                      p="3"
                      rounded="lg"
                      bg="bg.error"
                      borderWidth="1px"
                      borderColor="border.error"
                      fontSize="xs"
                      color="fg.error"
                    >
                      {importError}
                    </Box>
                  )}

                  <Box
                    fontSize="11px"
                    color="fg.muted"
                    bg="bg.subtle"
                    rounded="lg"
                    p="3"
                    lineHeight="relaxed"
                  >
                    <Text fontWeight="bold" mb="0.5">
                      CSV フォーマットのヒント:
                    </Text>
                    <Text>
                      列「WBS, タスク名, 種別, 開始日, 終了日, 進捗率(%), 担当者, 先行タスク,
                      メモ」に対応しています。WBS 番号（例: <code>1.1</code>）から親階層を、先行タスク（例:{' '}
                      <code>1.1FS+1</code>）から依存関係を自動で復元します。
                    </Text>
                  </Box>
                </VStack>
              </Tabs.Panel>
            </Tabs.Panels>
          </Tabs.Root>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
};
