import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Play,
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
  const [selectedId, setSelectedId] = useState<string>(automations[0]?.id || '');
  const [sandboxRanId, setSandboxRanId] = useState<string | null>(null);

  const selectedWorkflow =
    automations.find((a) => a.id === selectedId) || automations[0] || null;

  const configuredCount = automations.filter((a) => a.readiness === 'Configured').length;
  const testedCount = automations.filter((a) => a.readiness === 'Tested').length;
  const activeCount = automations.filter((a) => a.readiness === 'Active').length;

  const getReadinessStyle = (readiness: AutomationReadiness) => {
    switch (readiness) {
      case 'Active':
        return {
          text: 'text-[#15803D] font-semibold',
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />,
        };
      case 'Tested':
        return {
          text: 'text-[#9A7209] font-semibold',
          icon: <Clock className="w-3.5 h-3.5 text-[#9A7209]" />,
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
            Automation Readiness Notice — No Active Production Automation ({activeCount} Active)
          </h2>
          <p className="text-xs text-neutral-300 leading-relaxed max-w-4xl">
            Workflow classifications below reflect actual current implementation status. The n8n
            post-ride workflow (<strong>AUTO-01</strong>) has been tested with{' '}
            <strong>Execute Once</strong> to the owner&apos;s own email address and remains{' '}
            <strong>unpublished</strong>. Google Forms connects externally to the Google Sheets
            workbook, while this Google AI Studio application is{' '}
            {metadata.isLiveConnected ? (
              <strong className="text-[#15803D]">
                CONNECTED to Google Sheets ({metadata.sourceName}) in read-only mode
              </strong>
            ) : (
              <strong className="text-[#E2BE4E]">NOT directly connected to Google Sheets</strong>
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
            Schema and external collection rules defined; not directly synced to this app.
          </p>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Tested (Unpublished / Local)</span>
            <Clock className="w-4 h-4 text-[#9A7209]" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-[#9A7209] tabular-nums">
            {testedCount}
          </div>
          <p className="mt-1.5 text-xs text-neutral-500">
            Includes n8n AUTO-01 tested to owner email (unpublished) and local PDF/TXT report export.
          </p>
        </div>

        <div className="bg-white border border-neutral-200/90 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-500">Active (Live Production)</span>
            <CheckCircle2 className="w-4 h-4 text-neutral-400" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold text-neutral-700 tabular-nums">
            {activeCount}
          </div>
          <p className="mt-1.5 text-xs text-neutral-500">
            No live customer messaging, SMS, or production Google Sheets sync is running.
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
            Explicit separation between external Google Workspace tools and this demonstration app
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
                  Tested · Unpublished
                </td>
                <td className="py-3 px-6 text-neutral-600">
                  Watches Rides.Ride_Status, checks Completed + blank Follow_Up_Sent, sends Gmail to
                  owner test inbox (Execute Once enabled), updates Follow_Up_Sent = Yes.
                </td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-neutral-900">
                  Google Forms ↔ External Google Sheets Workbook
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
                  Google Sheets ↔ This Google AI Studio App (AUTO-04)
                </td>
                <td
                  className={`py-3 px-4 font-semibold ${
                    metadata.isLiveConnected ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {metadata.externalWorkbookReference.connectionStatus}
                </td>
                <td className="py-3 px-6 text-neutral-600">
                  {metadata.isLiveConnected
                    ? `App runs in ${metadata.dataMode} synced from "${metadata.sourceName}"${metadata.lastSyncedAt ? ` (last synced ${metadata.lastSyncedAt})` : ''}. Server-side Google Service Account credentials stay strictly in environment variables.`
                    : `App currently runs in ${metadata.dataMode} using the 72-ride demonstration dataset. No Google Service Account keys or secrets are stored in frontend code.`}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-neutral-900">
                  Production Customer Messaging / SMS / Auto-Reporting
                </td>
                <td className="py-3 px-4 font-semibold text-neutral-700">
                  0 Active Workflows
                </td>
                <td className="py-3 px-6 text-neutral-600">
                  45-minute delay, SMS delivery, consent gating, and automated monthly emails are
                  planned future improvements, not active features.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Workflow Selector + Inspector Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3">
          {automations.map((wf) => {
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
                        ? wf.readiness === 'Tested'
                          ? 'text-[#E2BE4E]'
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
                Required Future Production Safeguards (Not Yet Active)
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
              External Workbook Schema Contract (
              {metadata.isLiveConnected ? 'Connected' : 'Not Connected'})
            </h3>
          </div>
          <span
            className={`text-xs font-mono-tabular font-semibold ${
              metadata.isLiveConnected ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            AUTO-04 Status: {metadata.externalWorkbookReference.connectionStatus}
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
            ? 'Currently active in Live Data Mode via authenticated read-only Google Sheets sync.'
            : 'Kept strictly separate from the active 72-ride demonstration dataset until connected.'}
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
