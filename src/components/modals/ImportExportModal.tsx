import React, { useMemo, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  Grid,
  HStack,
  Input,
  Modal,
  NativeSelect,
  Tabs,
  Text,
  VStack,
} from '@yamada-ui/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  Printer,
  Table2,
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
  buildProjectFromExcelSheet,
  downloadProjectExcel,
  guessExcelColumnMapping,
  inspectExcelWorkbook,
  type ExcelColumnMapping,
  type ExcelImportResult,
  type ExcelWorkbookInspection,
} from '../../persistence/excelIO';
import {
  exportGanttAsPdfPrint,
  exportGanttAsPng,
  exportGanttAsSvg,
} from '../../persistence/exportRenderer';

interface ImportExportModalProps {
  rows: ComputedTaskRow[];
  criticalDependencyIds: Set<string>;
}

const MAPPING_FIELDS: Array<{ key: keyof ExcelColumnMapping; label: string; hint?: string }> = [
  { key: 'wbs', label: 'WBS 番号', hint: '例: 1.1.2' },
  { key: 'group1', label: '大項目 (親階層1)' },
  { key: 'group2', label: '中項目 (親階層2)' },
  { key: 'title', label: 'タスク名 (必須/小項目)' },
  { key: 'type', label: '種別 (task/milestone)' },
  { key: 'startDate', label: '開始日' },
  { key: 'endDate', label: '終了日' },
  { key: 'progress', label: '進捗率 (%)' },
  { key: 'assignee', label: '担当者' },
  { key: 'predecessors', label: '先行タスク (例: 1.1FS+1)' },
  { key: 'estimatedHours', label: '見積工数 (h)' },
  { key: 'notes', label: 'メモ・備考' },
];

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
  const [excelIncludeBaseline, setExcelIncludeBaseline] = useState(false);
  const [excelIncludeGantt, setExcelIncludeGantt] = useState(true);

  // Excel 3-Step Import Wizard State
  const [excelBuffer, setExcelBuffer] = useState<ArrayBuffer | null>(null);
  const [excelInspection, setExcelInspection] = useState<ExcelWorkbookInspection | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [selectedSheetName, setSelectedSheetName] = useState('');
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [importProjectName, setImportProjectName] = useState('');
  const [mapping, setMapping] = useState<ExcelColumnMapping>({
    wbs: null,
    title: null,
    group1: null,
    group2: null,
    type: null,
    startDate: null,
    endDate: null,
    progress: null,
    assignee: null,
    predecessors: null,
    estimatedHours: null,
    notes: null,
  });
  const [customFieldCols, setCustomFieldCols] = useState<number[]>([]);
  const [previewResult, setPreviewResult] = useState<ExcelImportResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeSheet = useMemo(
    () => excelInspection?.sheets.find((s) => s.name === selectedSheetName) ?? null,
    [excelInspection, selectedSheetName]
  );

  const headerCells = useMemo(() => {
    if (!activeSheet) return [];
    return activeSheet.previewRows[headerRowIndex] ?? [];
  }, [activeSheet, headerRowIndex]);

  const mappedIndices = useMemo(() => {
    const set = new Set<number>();
    Object.values(mapping).forEach((v) => {
      if (typeof v === 'number') set.add(v);
    });
    return set;
  }, [mapping]);

  const unmappedCols = useMemo(() => {
    const list: Array<{ idx: number; label: string }> = [];
    headerCells.forEach((h, idx) => {
      if (!mappedIndices.has(idx) && h.trim()) {
        list.push({ idx, label: h.trim() });
      }
    });
    return list;
  }, [headerCells, mappedIndices]);

  const isOpen = activeModal === 'io' && Boolean(currentProject);
  if (!isOpen || !currentProject) return null;

  const snapshot = { project: currentProject, tasks, dependencies };
  const safeName = currentProject.name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'guntt-project';

  const resetWizard = () => {
    setExcelBuffer(null);
    setExcelInspection(null);
    setWizardStep(1);
    setSelectedSheetName('');
    setHeaderRowIndex(0);
    setPreviewResult(null);
    setCustomFieldCols([]);
    setImportError(null);
  };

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

  const handleExportExcel = async () => {
    setBusy(true);
    try {
      await downloadProjectExcel(snapshot, `${safeName}.xlsx`, {
        includeBaselineRows: excelIncludeBaseline,
        includeGanttGrid: excelIncludeGantt,
      });
      pushToast('Excel 工程表 (.xlsx) を出力しました', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Excel 出力に失敗しました', 'error');
    } finally {
      setBusy(false);
    }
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

  const detectInitialHeaderRow = (previewRows: string[][]): number => {
    for (let i = 0; i < Math.min(8, previewRows.length); i++) {
      const joined = previewRows[i].join(' ');
      if (/(タスク|項目|開始|終了|WBS|title|start|end)/i.test(joined)) {
        return i;
      }
    }
    return 0;
  };

  const handleImportFile = async (file: File) => {
    setImportError(null);
    setBusy(true);
    try {
      const lower = file.name.toLowerCase();
      const baseName = file.name.replace(/\.[^.]+$/, '');

      if (lower.endsWith('.xlsx')) {
        const buf = await file.arrayBuffer();
        const inspection = await inspectExcelWorkbook(buf);
        const firstSheet = inspection.sheets[0];
        const guessedHeaderIdx = detectInitialHeaderRow(firstSheet.previewRows);
        const headers = firstSheet.previewRows[guessedHeaderIdx] ?? [];
        const guessedMap = guessExcelColumnMapping(headers);

        setExcelBuffer(buf);
        setExcelInspection(inspection);
        setSelectedSheetName(firstSheet.name);
        setHeaderRowIndex(guessedHeaderIdx);
        setImportProjectName(baseName);
        setMapping(guessedMap);
        setCustomFieldCols(
          headers
            .map((h, idx) => ({ h, idx }))
            .filter(({ h }) => /^cf:/i.test(h.trim()))
            .map(({ idx }) => idx)
        );
        setPreviewResult(null);
        setWizardStep(1);
        return;
      }

      const text = await file.text();
      const imported = lower.endsWith('.json')
        ? parseProjectFromJson(text)
        : parseProjectFromCsv(text, baseName);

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

  const handleGoStep2 = () => {
    if (!activeSheet) return;
    const headers = activeSheet.previewRows[headerRowIndex] ?? [];
    setMapping(guessExcelColumnMapping(headers));
    setCustomFieldCols(
      headers
        .map((h, idx) => ({ h, idx }))
        .filter(({ h }) => /^cf:/i.test(h.trim()))
        .map(({ idx }) => idx)
    );
    setImportError(null);
    setWizardStep(2);
  };

  const handleGoStep3 = async () => {
    if (!excelBuffer || !selectedSheetName) return;
    setBusy(true);
    setImportError(null);
    try {
      const res = await buildProjectFromExcelSheet(excelBuffer, {
        sheetName: selectedSheetName,
        headerRowIndex,
        projectName: importProjectName,
        mapping,
        customFieldColIndices: customFieldCols.filter((idx) => !mappedIndices.has(idx)),
      });
      setPreviewResult(res);
      setWizardStep(3);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Excel データの検証に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!previewResult) return;
    setBusy(true);
    try {
      await importSnapshot(previewResult.snapshot);
      pushToast(
        `Excel「${previewResult.snapshot.project.name}」(${previewResult.summary.taskCount}タスク) をインポートしました`,
        'success'
      );
      resetWizard();
      setActiveModal('none');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'インポートに失敗しました');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal.Root
      open={isOpen}
      onClose={() => {
        resetWizard();
        setActiveModal('none');
      }}
      size={excelInspection ? '2xl' : 'lg'}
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
              {/* Export Tab */}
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
                      Excel 工程表（.xlsx）— 書式・ガント帯・A3 横向き印刷設定付き
                    </Text>
                    <VStack
                      gap="2.5"
                      p="3"
                      rounded="xl"
                      bg="bg.subtle"
                      borderWidth="1px"
                      borderColor="border"
                      align="stretch"
                    >
                      <Flex align="center" justify="space-between" gap="3" wrap="wrap">
                        <HStack gap="2.5">
                          <Table2 size={22} color="#059669" />
                          <Box>
                            <Text fontSize="xs" fontWeight="bold">
                              体裁付き Excel 工程表 (.xlsx)
                            </Text>
                            <Text fontSize="11px" color="fg.muted">
                              階層インデント・予実差・進捗色分けガント帯・枠固定・オートフィルタ付き
                            </Text>
                          </Box>
                        </HStack>
                        <Button
                          size="xs"
                          colorScheme="emerald"
                          variant="solid"
                          disabled={busy}
                          onClick={() => void handleExportExcel()}
                        >
                          {busy ? '生成中...' : '.xlsx 出力'}
                        </Button>
                      </Flex>
                      <HStack gap="4" flexWrap="wrap" pt="1">
                        <Checkbox
                          size="sm"
                          colorScheme="indigo"
                          checked={excelIncludeGantt}
                          onChange={(e) => setExcelIncludeGantt(e.target.checked)}
                        >
                          <Text fontSize="11px">右側にガントチャート帯を描画</Text>
                        </Checkbox>
                        <Checkbox
                          size="sm"
                          colorScheme="indigo"
                          checked={excelIncludeBaseline}
                          onChange={(e) => setExcelIncludeBaseline(e.target.checked)}
                        >
                          <Text fontSize="11px">計画（基準線）比較行を併記</Text>
                        </Checkbox>
                      </HStack>
                    </VStack>
                  </Box>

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
                      データ出力（バックアップ・CSV連携）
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
                              BOM付 UTF-8・WBS階層/CF付
                            </Text>
                          </Box>
                        </HStack>
                      </Button>
                    </Grid>
                  </Box>
                </VStack>
              </Tabs.Panel>

              {/* Import Tab */}
              <Tabs.Panel index={1} p="0">
                {!excelInspection ? (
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
                        Excel (.xlsx) / JSON / CSV ファイルをドロップ / クリックして選択
                      </Text>
                      <Text fontSize="xs" color="fg.muted" mt="1">
                        Excel ファイルは 3 ステップの列マッピングウィザードで既存工程表を柔軟に取り込めます
                      </Text>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,.json,.csv,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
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
                        対応フォーマットのヒント:
                      </Text>
                      <Text>
                        • <strong>Excel (.xlsx)</strong>: 大項目/中項目/小項目、WBS 番号、インデント階層のいずれからでも自動ツリー化。未マッピング列はワンクリックでカスタム項目として取込可能。
                        <br />• <strong>CSV</strong>: 列「WBS, タスク名, 種別, 開始日, 終了日, 進捗率(%), 担当者, 先行タスク, メモ, CF:...」に対応。
                      </Text>
                    </Box>
                  </VStack>
                ) : (
                  /* Excel 3-Step Import Wizard */
                  <VStack gap="4" align="stretch" fontSize="xs">
                    {/* Stepper Indicator */}
                    <Flex align="center" justify="space-between" gap="2" wrap="wrap">
                      <HStack gap="2">
                        {[
                          { step: 1, label: '1. シート・ヘッダー行' },
                          { step: 2, label: '2. 列マッピング' },
                          { step: 3, label: '3. 検証・取込' },
                        ].map((s) => (
                          <Badge
                            key={s.step}
                            size="sm"
                            variant={wizardStep === s.step ? 'solid' : 'subtle'}
                            colorScheme={wizardStep >= s.step ? 'indigo' : 'gray'}
                          >
                            {s.label}
                          </Badge>
                        ))}
                      </HStack>
                      <Button size="xs" variant="ghost" onClick={resetWizard}>
                        ファイルを変更
                      </Button>
                    </Flex>

                    {importError && (
                      <Box
                        p="2.5"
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

                    {/* Step 1: Sheet & Header Row */}
                    {wizardStep === 1 && activeSheet && (
                      <VStack gap="3" align="stretch">
                        <Grid templateColumns={{ base: '1fr', sm: '1fr 1fr 120px' }} gap="2.5">
                          <Box>
                            <Text fontSize="10px" fontWeight="semibold" color="fg.muted" mb="1">
                              取り込むシート
                            </Text>
                            <NativeSelect.Root
                              size="xs"
                              value={selectedSheetName}
                              onChange={(e) => {
                                const nextName = e.target.value;
                                setSelectedSheetName(nextName);
                                const sh = excelInspection.sheets.find((s) => s.name === nextName);
                                if (sh) {
                                  setHeaderRowIndex(detectInitialHeaderRow(sh.previewRows));
                                }
                              }}
                            >
                              {excelInspection.sheets.map((sh) => (
                                <NativeSelect.Option key={sh.name} value={sh.name}>
                                  {sh.name} ({sh.rowCount}行)
                                </NativeSelect.Option>
                              ))}
                            </NativeSelect.Root>
                          </Box>
                          <Box>
                            <Text fontSize="10px" fontWeight="semibold" color="fg.muted" mb="1">
                              作成するプロジェクト名
                            </Text>
                            <Input
                              size="xs"
                              minW="0"
                              enterKeyHint="done"
                              fontSize={{ base: 'md', sm: 'xs' }}
                              value={importProjectName}
                              onChange={(e) => setImportProjectName(e.target.value)}
                            />
                          </Box>
                          <Box>
                            <Text fontSize="10px" fontWeight="semibold" color="fg.muted" mb="1">
                              ヘッダー行
                            </Text>
                            <NativeSelect.Root
                              size="xs"
                              value={String(headerRowIndex)}
                              onChange={(e) => setHeaderRowIndex(Number(e.target.value))}
                            >
                              {activeSheet.previewRows.slice(0, 10).map((_, idx) => (
                                <NativeSelect.Option key={idx} value={String(idx)}>
                                  {idx + 1} 行目
                                </NativeSelect.Option>
                              ))}
                            </NativeSelect.Root>
                          </Box>
                        </Grid>

                        <Box
                          borderWidth="1px"
                          borderColor="border"
                          rounded="lg"
                          overflowX="auto"
                          maxH="220px"
                          overflowY="auto"
                        >
                          <Box as="table" w="full" fontSize="10px" style={{ borderCollapse: 'collapse' }}>
                            <Box as="tbody">
                              {activeSheet.previewRows.slice(0, 12).map((rowCells, rIdx) => (
                                <Box
                                  as="tr"
                                  key={rIdx}
                                  cursor="pointer"
                                  bg={rIdx === headerRowIndex ? 'indigo.subtle' : undefined}
                                  fontWeight={rIdx === headerRowIndex ? 'bold' : 'normal'}
                                  onClick={() => setHeaderRowIndex(rIdx)}
                                >
                                  <Box
                                    as="td"
                                    px="1.5"
                                    py="1"
                                    borderBottomWidth="1px"
                                    borderRightWidth="1px"
                                    borderColor="border.subtle"
                                    fontFamily="mono"
                                    color="fg.muted"
                                    w="28px"
                                  >
                                    {rIdx + 1}
                                  </Box>
                                  {rowCells.slice(0, 12).map((c, cIdx) => (
                                    <Box
                                      as="td"
                                      key={cIdx}
                                      px="1.5"
                                      py="1"
                                      borderBottomWidth="1px"
                                      borderRightWidth="1px"
                                      borderColor="border.subtle"
                                      maxW="120px"
                                      truncated
                                    >
                                      {c}
                                    </Box>
                                  ))}
                                </Box>
                              ))}
                            </Box>
                          </Box>
                        </Box>

                        <Flex justify="flex-end">
                          <Button
                            size="xs"
                            colorScheme="indigo"
                            endIcon={<ArrowRight size={13} />}
                            onClick={handleGoStep2}
                          >
                            次へ（列マッピング）
                          </Button>
                        </Flex>
                      </VStack>
                    )}

                    {/* Step 2: Column Mapping & Custom Fields */}
                    {wizardStep === 2 && (
                      <VStack gap="3.5" align="stretch">
                        <Grid templateColumns={{ base: '1fr', sm: 'repeat(2, 1fr)' }} gap="2">
                          {MAPPING_FIELDS.map((field) => (
                            <Flex
                              key={field.key}
                              align="center"
                              justify="space-between"
                              gap="2"
                              p="1.5"
                              rounded="md"
                              bg="bg.subtle"
                            >
                              <Box minW="0">
                                <Text fontSize="11px" fontWeight="semibold">
                                  {field.label}
                                </Text>
                                {field.hint && (
                                  <Text fontSize="9px" color="fg.subtle">
                                    {field.hint}
                                  </Text>
                                )}
                              </Box>
                              <NativeSelect.Root
                                size="xs"
                                w="140px"
                                flexShrink={0}
                                bg="bg"
                                value={mapping[field.key] !== null ? String(mapping[field.key]) : ''}
                                onChange={(e) =>
                                  setMapping((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value === '' ? null : Number(e.target.value),
                                  }))
                                }
                              >
                                <NativeSelect.Option value="">（割り当てなし）</NativeSelect.Option>
                                {headerCells.map((h, idx) =>
                                  h.trim() ? (
                                    <NativeSelect.Option key={idx} value={String(idx)}>
                                      {idx + 1}: {h.trim()}
                                    </NativeSelect.Option>
                                  ) : null
                                )}
                              </NativeSelect.Root>
                            </Flex>
                          ))}
                        </Grid>

                        {unmappedCols.length > 0 && (
                          <Box
                            p="2.5"
                            rounded="lg"
                            borderWidth="1px"
                            borderColor="border.subtle"
                            bg="bg.subtle"
                          >
                            <Text fontSize="11px" fontWeight="semibold" color="fg.muted" mb="1.5">
                              未マッピング列をカスタム項目として取り込む
                            </Text>
                            <Flex wrap="wrap" gap="2.5">
                              {unmappedCols.map((col) => {
                                const checked = customFieldCols.includes(col.idx);
                                return (
                                  <Checkbox
                                    key={col.idx}
                                    size="sm"
                                    checked={checked}
                                    onChange={() =>
                                      setCustomFieldCols((prev) =>
                                        checked
                                          ? prev.filter((i) => i !== col.idx)
                                          : [...prev, col.idx]
                                      )
                                    }
                                  >
                                    <Text fontSize="11px">{col.label}</Text>
                                  </Checkbox>
                                );
                              })}
                            </Flex>
                          </Box>
                        )}

                        <Flex justify="space-between">
                          <Button
                            size="xs"
                            variant="outline"
                            startIcon={<ArrowLeft size={13} />}
                            onClick={() => setWizardStep(1)}
                          >
                            戻る
                          </Button>
                          <Button
                            size="xs"
                            colorScheme="indigo"
                            disabled={busy}
                            endIcon={<ArrowRight size={13} />}
                            onClick={() => void handleGoStep3()}
                          >
                            {busy ? '検証中...' : '次へ（検証・プレビュー）'}
                          </Button>
                        </Flex>
                      </VStack>
                    )}

                    {/* Step 3: Verification & Execute */}
                    {wizardStep === 3 && previewResult && (
                      <VStack gap="3.5" align="stretch">
                        <Grid templateColumns="repeat(4, 1fr)" gap="2">
                          <Box p="2.5" rounded="lg" bg="bg.subtle" textAlign="center">
                            <Text fontSize="10px" color="fg.muted">
                              タスク数
                            </Text>
                            <Text fontSize="lg" fontWeight="bold" fontFamily="mono">
                              {previewResult.summary.taskCount}
                            </Text>
                          </Box>
                          <Box p="2.5" rounded="lg" bg="bg.subtle" textAlign="center">
                            <Text fontSize="10px" color="fg.muted">
                              依存関係
                            </Text>
                            <Text fontSize="lg" fontWeight="bold" fontFamily="mono">
                              {previewResult.summary.dependencyCount}
                            </Text>
                          </Box>
                          <Box p="2.5" rounded="lg" bg="bg.subtle" textAlign="center">
                            <Text fontSize="10px" color="fg.muted">
                              メンバー
                            </Text>
                            <Text fontSize="lg" fontWeight="bold" fontFamily="mono">
                              {previewResult.summary.memberCount}
                            </Text>
                          </Box>
                          <Box p="2.5" rounded="lg" bg="bg.subtle" textAlign="center">
                            <Text fontSize="10px" color="fg.muted">
                              カスタム項目
                            </Text>
                            <Text fontSize="lg" fontWeight="bold" fontFamily="mono">
                              {previewResult.summary.customFieldCount}
                            </Text>
                          </Box>
                        </Grid>

                        {previewResult.warnings.length > 0 ? (
                          <VStack
                            gap="1"
                            p="2.5"
                            rounded="lg"
                            bg="amber.subtle"
                            borderWidth="1px"
                            borderColor="amber.muted"
                            align="stretch"
                            maxH="130px"
                            overflowY="auto"
                          >
                            <HStack gap="1.5" fontWeight="bold" color="amber.700">
                              <AlertTriangle size={13} />
                              <Text>補正・スキップ警告 ({previewResult.warnings.length}件)</Text>
                            </HStack>
                            {previewResult.warnings.map((w, i) => (
                              <Text key={i} fontSize="11px">
                                • {w}
                              </Text>
                            ))}
                          </VStack>
                        ) : (
                          <HStack
                            gap="2"
                            p="2.5"
                            rounded="lg"
                            bg="emerald.subtle"
                            color="fg.success"
                          >
                            <CheckCircle2 size={15} />
                            <Text fontWeight="semibold">
                              検証エラーなし：そのまま新規プロジェクトとして安全に取り込めます
                            </Text>
                          </HStack>
                        )}

                        <Flex justify="space-between">
                          <Button
                            size="xs"
                            variant="outline"
                            startIcon={<ArrowLeft size={13} />}
                            onClick={() => setWizardStep(2)}
                          >
                            列マッピングへ戻る
                          </Button>
                          <Button
                            size="xs"
                            colorScheme="indigo"
                            variant="solid"
                            disabled={busy}
                            onClick={() => void handleConfirmExcelImport()}
                          >
                            インポート実行
                          </Button>
                        </Flex>
                      </VStack>
                    )}
                  </VStack>
                )}
              </Tabs.Panel>
            </Tabs.Panels>
          </Tabs.Root>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
};
