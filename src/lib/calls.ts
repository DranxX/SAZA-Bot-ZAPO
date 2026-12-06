// By DranxX Creative
/**
 * Calling support — wires the @zapo-js/voip plugin onto the client and applies
 * the configured call policy: auto-reject (default) or ignore, with an optional
 * owner notification. The core `call` event (read-only) is logged either way.
 * Note: the voip plugin is optional — without its native peers the bot still
 * reports calls through the core event but cannot accept/reject them.
 */

export interface CallPolicy {
  mode: 'reject' | 'ignore';
  notifyOwner: boolean;
}

function ownerJid(ownerNum: string): string | null {
  const digits = String(ownerNum || '').replace(/\D/g, '');
  return digits ? `${digits}@s.whatsapp.net` : null;
}

export function setupCallHandlers(sock: any, config: any): void {
  const policy: CallPolicy = {
    mode: config?.calls?.mode === 'ignore' ? 'ignore' : 'reject',
    notifyOwner: config?.calls?.notifyOwner !== false,
  };

  sock.on('call', (event: any) => {
    console.log('[call]', event.type, event.isVideo ? 'video' : 'voice', 'from', event.callerPnJid ?? event.callCreatorJid ?? '?');
  });

  sock.on('voip_call_incoming', async (call: any) => {
    console.log('[voip] incoming', call.callId, 'from', call.peerJid);
    if (policy.mode === 'reject') {
      try { await sock.voip.rejectCall(call.callId); } catch (e: any) {
        console.error('[voip] reject failed:', e.message);
      }
    }
    if (policy.notifyOwner) {
      const target = ownerJid(config.owner);
      const from = call.peerJid || '?';
      if (target && from !== target) {
        const phone = String(from).split('@')[0].split(':')[0];
        await sock.message.send(target, {
          type: 'text',
          text: `📞 Missed incoming call from @${phone}${call.isVideo ? ' (video)' : ''}`,
        }, { mentions: [from] }).catch(() => {});
      }
    }
  });

  sock.on('voip_call_ended', (call: any) => {
    console.log('[voip] call ended', call.callId);
  });
}

/** Attach the voip plugin when its optional deps are available; never fatal. */
export async function loadVoipPlugin(): Promise<any | null> {
  try {
    const { voipPlugin } = await import('@zapo-js/voip');
    return voipPlugin({ maxConcurrentCalls: 1 });
  } catch (e: any) {
    console.warn('[voip] plugin unavailable — calls are report-only:', e.message);
    return null;
  }
}
