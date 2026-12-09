import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Play,
  Radio,
  Settings2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  AutomationReadiness,
  AutomationWorkflow,
  DataSourceMetadata,
} from '../types/transport';

interface AutomationOverviewViewProps {
  automations: AutomationWorkflow[];
  metadata: DataSourceMetadata;
}

export const AutomationOverviewView: React.FC<AutomationOverviewViewProps> = ({
  automations,
  metadata,
}) => {
  const effectiveAutomations = useMemo(
    () =>
      automations.map((wf) => {
        if (wf.id !== 'AUTO-04') return wf;
        if (metadata.isLiveConnected) {
          return {
            ...wf,
            readiness: 'Active' as AutomationReadiness,
            connectionBoundary:
              'Server-Side Read-Only Connected — This Web App ← Google Sheets API v4 (Service Account)',
            executionState: `Active in Live Data Mode (${metadata.sourceName}${
              metadata.lastSyncedAt ? ` · synced ${metadata.lastSyncedAt}` : ''
            })`,
            sampleMessagePreview: `Connected (Read-Only): "${metadata.sourceName}" synced via server-side Google Service Account (spreadsheets.readonly). Live Data Mode is active without writing back to Google Sheets.`,
          };
        }
        return wf;
      }),
    [automations, metadata.isLiveConnected, metadata.lastSyncedAt, metadata.sourceName]
  );

  const [selectedId, setSelectedId] = useState<string>(effectiveAutomations[0]?.id || '');
  const [sandboxRanId, setSandboxRanId] = useState<string | null>(null);

  const selectedWorkflow =
    effectiveAutomations.find((a) => a.id === selectedId) || effectiveAutomations[0] || null;

  const configuredCount = effectiveAutomations.filter((a) => a.readiness === 'Configured').length;
  const testedCount = effectiveAutomations.filter((a) => a.readiness === 'Tested').length;
  const publishedCount = effectiveAutomations.filter((a) => a.readiness === 'Published').length;
  const activeCount = effectiveAutomations.filter((a) => a.readiness === 'Active').length;
  const publishedOrActiveCount = publishedCount + activeCount;

  const getReadinessStyle = (readiness: AutomationReadiness) => {
    switch (readiness) {
      case 'Active':
        return {
          text: 'text-[#15803D] font-semibold',
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />,
        };
      case 'Published':
        return {
          text: 'text-[#9A7209] font-semibold',
          icon: <Radio className="w-3.5 h-3.5 text-[#9A7209]" />,
        };
      case 'Tested':
        return {
          text: 'text-neutral-700 font-semibold',
          icon: <Clock className="w-3.5 h-3.5 text-neutral-600" />,
        };
      case 'Configured':
        return {
          text: 'text-neutral-700 font-semibold',
          icon: <Settings2 className="w-3.5 h-3.5 text-neutral-600" />,
        };
    }
  };

  return (
    <div className="space-y-6">
      {/* Honest Architecture & Readiness Disclosure */}
      <div className="bg-[#111113] text-white rounded-lg p-5 flex items-start gap-3.5">
        <ShieldAlert className="w-5 h-5 text-[#E2BE4E] shrink-0 mt-0.5" />
        <div className="space-y-1.5">
          <h2 className="font-display text-sm font-semibold text-white">
            Automation Readiness Notice — {publishedCount} Published (n8n, Owner-Tested) ·{' '}
            {activeCount} Active Read-Only App Sync · 0 Verified Live Customer Sends
          </h2>
          <p className="text-xs text-neutral-300 leading-relaxed max-w-4xl">
            Workflow classifications below reflect actual verified status. The external n8n
            post-ride workflow (<strong>AUTO-01</strong>) is <strong>Published</strong> in n8n and
            watches the <code>Rides</code> sheet for completed rides, checks that{' '}
            <code>Follow_Up_Sent</code> is blank, sends a Gmail follow-up, and updates{' '}
            <code>Follow_Up_Sent</code> to <code>Yes</code>; it was tested using the{' '}
            <strong>owner&apos;s email</strong>, and{' '}
            <strong>live customer delivery has not been verified</strong>. Google Forms connects
            externally to the Google Sheets workbook, while this web application uses a{' '}
            <strong>server-side, read-only Google Sheets integration (AUTO-04)</strong> that is{' '}
            {metadata.isLiveConnected ? (
              <strong className="text-[#15803D]">
                CONNECTED to Google Sheets ({metadata.sourceName}) in read-only Live Data Mode
              </strong>
            ) : (
              <strong className="text-[#E2BE4E]">
                currently in Demo Mode (not actively synced to Live Data Mode)
              </strong>
            )}
            .
          </p>
        </div>
      </div>

      {/* 3-State Readiness Matrix */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Configured Workflows</span>
            <Settings2 className="w-4 h-4 text-neutral-500" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-[#111113] tabular-nums">
            {configuredCount}
          </div>
          <p className="mt-1.5 text-xs text-neutral-500">
            {metadata.isLiveConnected
              ? 'Google Forms collects responses into the external workbook (AUTO-02).'
              : 'External form collection (AUTO-02) and read-only Sheets connector ready in Demo Mode (AUTO-04).'}
          </p>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Tested (Local Reporting)</span>
            <Clock className="w-4 h-4 text-neutral-600" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-[#111113] tabular-nums">
            {testedCount}
          </div>
          <p className="mt-1.5 text-xs text-neutral-500">
            Local PDF and TXT executive brief generation tested in-browser (AUTO-03); no automated email dispatch.
          </p>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">
              Published / Active Workflows
            </span>
            <Radio
              className={`w-4 h-4 ${
                activeCount > 0 ? 'text-[#15803D]' : 'text-[#9A7209]'
              }`}
            />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-[#9A7209] tabular-nums">
            {publishedOrActiveCount}
          </div>
          <p className="mt-1.5 text-xs text-neutral-500">
            {publishedCount} Published in n8n (AUTO-01; owner-email tested, live customer delivery
            unverified) · {activeCount} Active read-only Sheets sync (AUTO-04) · 0 verified live
            customer sends.
          </p>
        </div>
      </section>

      {/* System Connection Boundary Matrix */}
      <section className="bg-white border border-neutral-200/90 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200">
          <h3 className="font-display text-sm font-semibold text-[#111113]">
            Current System Connection Boundaries
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Explicit separation between external n8n/Google Workspace tools and this read-only BI app
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-600 font-semibold">
                <th className="py-3 px-6">System Link</th>
                <th className="py-3 px-4">Current Status</th>
                <th className="py-3 px-6">Scope &amp; Verification Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              <tr>
                <td className="py-3 px-6 font-medium text-neutral-900">
                  Google Sheets ↔ Separate n8n Workflow (AUTO-01)
                </td>
                <td className="py-3 px-4 font-semibold text-[#9A7209]">
                  Published (Owner-Tested)
                </td>
                <td className="py-3 px-6 text-neutral-600">
                  Published in n8n: watches the <code>Rides</code> sheet for completed rides, checks
                  that <code>Follow_Up_Sent</code> is blank, sends a Gmail follow-up, and updates{' '}
                  <code>Follow_Up_Sent</code> to <code>Yes</code>. Tested using the owner&apos;s
                  email; live customer delivery has not been verified.
                </td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-neutral-900">
                  Google Forms → External Google Sheets Workbook (AUTO-02)
                </td>
                <td className="py-3 px-4 font-semibold text-neutral-700">
                  Connected Externally
                </td>
                <td className="py-3 px-6 text-neutral-600">
                  Writes customer form responses directly to the <code>Form Responses 1</code> tab
                  inside the external 150-ride workbook outside this web application.
                </td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-neutral-900">
                  Google Sheets → This Web App (AUTO-04, Server-Side Read-Only)
                </td>
                <td
                  className={`py-3 px-4 font-semibold ${
                    metadata.isLiveConnected ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {metadata.externalWorkbookReference.connectionStatus} (Read-Only)
                </td>
                <td className="py-3 px-6 text-neutral-600">
                  {metadata.isLiveConnected
                    ? `App runs in ${metadata.dataMode} reading from "${metadata.sourceName}"${
                        metadata.lastSyncedAt ? ` (last synced ${metadata.lastSyncedAt})` : ''
                      } via server-side Service Account (spreadsheets.readonly). Never writes back to Google Sheets.`
                    : `App currently runs in ${metadata.dataMode} using the 72-ride demonstration dataset. Server-side integration is strictly read-only (spreadsheets.readonly); no secrets are stored in frontend code.`}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-neutral-900">
                  Verified Live Customer Messaging / SMS / Auto-Reporting
                </td>
                <td className="py-3 px-4 font-semibold text-neutral-700">
                  0 Verified Live Customer Sends
                </td>
                <td className="py-3 px-6 text-neutral-600">
                  AUTO-01 is published in n8n but was tested using the owner&apos;s email only (live
                  customer delivery not verified). 45-minute delay, SMS delivery, consent gating,
                  and automated monthly emails remain unimplemented.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Workflow Selector + Inspector Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3">
          {effectiveAutomations.map((wf) => {
            const isSelected = selectedWorkflow?.id === wf.id;
            const style = getReadinessStyle(wf.readiness);
            return (
              <button
                key={wf.id}
                type="button"
                onClick={() => setSelectedId(wf.id)}
                className={`w-full text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#111113] text-white border-[#111113]'
                    : 'bg-white text-[#111113] border-neutral-200/90 hover:border-neutral-400'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`text-xs font-mono-tabular ${
                      isSelected ? 'text-[#E2BE4E]' : 'text-neutral-500'
                    }`}
                  >
                    {wf.id} · {wf.category}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-medium ${
                      isSelected
                        ? wf.readiness === 'Published'
                          ? 'text-[#E2BE4E]'
                          : wf.readiness === 'Active'
                          ? 'text-[#15803D]'
                          : 'text-neutral-200'
                        : style.text
                    }`}
                  >
                    {wf.readiness}
                  </span>
                </div>
                <div className="mt-1.5 font-display text-sm font-semibold">{wf.name}</div>
                <div
                  className={`mt-1 text-xs ${
                    isSelected ? 'text-neutral-300' : 'text-neutral-500'
                  }`}
                >
                  {wf.connectionBoundary}
                </div>
              </button>
            );
          })}
        </div>

        {selectedWorkflow && (
          <div className="lg:col-span-7 bg-white border border-neutral-200/90 rounded-lg p-6 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-neutral-200">
              <div>
                <div className="text-xs font-mono-tabular text-neutral-500">
                  {selectedWorkflow.id} · {selectedWorkflow.category}
                </div>
                <h3 className="font-display text-lg font-bold text-[#111113] mt-0.5">
                  {selectedWorkflow.name}
                </h3>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs bg-[#F7F6F2] border border-neutral-200 rounded-md px-3 py-1.5">
                {getReadinessStyle(selectedWorkflow.readiness).icon}
                <span className={getReadinessStyle(selectedWorkflow.readiness).text}>
                  Stage: {selectedWorkflow.readiness}
                </span>
              </div>
            </div>

            <p className="text-sm text-neutral-700 leading-relaxed">
              {selectedWorkflow.description}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[#F7F6F2] p-4 rounded-md">
              <div>
                <div className="text-neutral-500">Trigger</div>
                <div className="mt-1 font-medium text-neutral-900">
                  {selectedWorkflow.trigger}
                </div>
              </div>
              <div>
                <div className="text-neutral-500">Channel &amp; Execution State</div>
                <div className="mt-1 font-medium text-neutral-900">
                  {selectedWorkflow.channel} · {selectedWorkflow.executionState}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-neutral-900">
                Current Workflow Steps
              </div>
              <ol className="space-y-2">
                {selectedWorkflow.steps.map((step, i) => (
                  <li key={step} className="flex items-start gap-2.5 text-xs text-neutral-700">
                    <span className="font-mono-tabular font-semibold text-[#9A7209] shrink-0">
                      0{i + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-2 pt-3 border-t border-neutral-100">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111113]">
                <ShieldCheck className="w-4 h-4 text-[#9A7209]" />
                Verification Boundaries &amp; Operational Safeguards
              </div>
              <ul className="space-y-1.5 text-xs text-neutral-600 list-disc pl-5">
                {selectedWorkflow.futureSafeguards.map((sg) => (
                  <li key={sg}>{sg}</li>
                ))}
              </ul>
            </div>

            {/* Sandbox Dry-Run Preview */}
            <div className="pt-4 border-t border-neutral-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-neutral-900">
                    Local Sandbox Payload Preview
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    Renders sample output in-browser only — no external message or API call is sent.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSandboxRanId(selectedWorkflow.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#111113] text-white rounded-md hover:bg-neutral-800 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-[#E2BE4E]" />
                  Run Sandbox Preview
                </button>
              </div>

              <div className="border border-neutral-200 rounded-md p-4 bg-[#F7F6F2] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-neutral-600">
                  <span>
                    <strong className="text-neutral-900">Template:</strong>{' '}
                    {selectedWorkflow.samplePayloadTitle}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-neutral-500">
                    {sandboxRanId === selectedWorkflow.id
                      ? 'Sandbox preview rendered locally (Not sent)'
                      : 'Template preview'}
                  </span>
                </div>
                <div className="text-neutral-600">
                  <strong className="text-neutral-900">Target Recipient:</strong>{' '}
                  {selectedWorkflow.sampleRecipient}
                </div>
                <div className="p-3 bg-white border border-neutral-200 rounded text-neutral-800 leading-relaxed">
                  {selectedWorkflow.sampleMessagePreview}
                </div>
              </div>

              <p className="text-xs text-neutral-500 leading-relaxed">
                <strong className="text-neutral-700">Implementation Note:</strong>{' '}
                {selectedWorkflow.notes}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Google Sheets Target Workbook Schema Summary */}
      <section className="bg-white border border-neutral-200/90 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-[#9A7209]" />
            <h3 className="font-display text-base font-semibold text-[#111113]">
              External Workbook Read-Only Schema Contract (
              {metadata.isLiveConnected ? 'Connected' : 'Not Connected'})
            </h3>
          </div>
          <span
            className={`text-xs font-mono-tabular font-semibold ${
              metadata.isLiveConnected ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            AUTO-04 Status: {metadata.externalWorkbookReference.connectionStatus} (Read-Only)
          </span>
        </div>
        <p className="text-xs text-neutral-600 leading-relaxed">
          Target external workbook:{' '}
          <strong>{metadata.externalWorkbookReference.workbookName}</strong> (
          {metadata.externalWorkbookReference.expectedRecordCounts.rides} rides,{' '}
          {metadata.externalWorkbookReference.expectedRecordCounts.customers} customers,{' '}
          {metadata.externalWorkbookReference.expectedRecordCounts.drivers} drivers,{' '}
          {metadata.externalWorkbookReference.expectedRecordCounts.expenses} expenses,{' '}
          {metadata.externalWorkbookReference.expectedRecordCounts.feedback} feedback records, plus{' '}
          {metadata.externalWorkbookReference.additionalTabs.join(' & ')}).{' '}
          {metadata.isLiveConnected
            ? 'Currently active in Live Data Mode via server-side read-only Google Sheets sync (spreadsheets.readonly).'
            : 'Kept strictly separate from the active 72-ride demonstration dataset until connected in read-only Live Data Mode.'}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {metadata.sheetSchemaMapping.map((sheet) => (
            <div key={sheet.tabName} className="border border-neutral-200 rounded-md p-3.5 text-xs">
              <div className="font-semibold text-[#111113]">{sheet.tabName}</div>
              <div className="text-[11px] font-mono-tabular text-[#9A7209] mt-0.5">
                Primary Key: {sheet.primaryKey}
              </div>
              <div className="mt-2 text-[11px] font-mono-tabular text-neutral-500 leading-relaxed">
                {sheet.columns.join(', ')}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
