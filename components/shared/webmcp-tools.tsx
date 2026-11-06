'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/lib/i18n-provider';
import { localePath, siteUrl } from '@/lib/i18n';
import { generateUnguessableSiteName, isSiteNameValid } from '@/lib/site';
import { registerWebMcpTools, textResult } from '@/lib/webmcp';

const NO_ARGS = { type: 'object', properties: {}, additionalProperties: false };

/**
 * Page-wide WebMCP tools. The editor adds read/write tools of its own once the
 * user unlocks a note (components/editor/encrypted-editor.tsx).
 */
export function WebMcpTools() {
  const router = useRouter();
  const { locale } = useTranslation();

  useEffect(() => {
    const controller = new AbortController();
    registerWebMcpTools(
      [
        {
          name: 'open_protected_note',
          title: 'Open a Protected Text note',
          description:
            'Open the note with this name in the current tab. The user then enters the password, and the page decrypts the note locally. A name nobody has used yet starts a new note.',
          inputSchema: {
            type: 'object',
            properties: {
              siteName: {
                type: 'string',
                description:
                  'Note name: 3-32 characters of a-z, 0-9 and "-", starting with a letter or digit',
                pattern: '^[a-z0-9][a-z0-9-]{2,31}$',
              },
            },
            required: ['siteName'],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true },
          execute: async (input) => {
            const siteName = input?.siteName;
            if (typeof siteName !== 'string' || !isSiteNameValid(siteName))
              return textResult(
                'Invalid note name: use 3-32 characters of a-z, 0-9 and "-", starting with a letter or digit. api, mcp and pro are reserved.',
                true,
              );
            const path = localePath(locale, `/${siteName}`);
            router.push(path as any);
            return textResult(
              `Opened ${siteUrl}${path}. Ask the user to enter the note password in the page.`,
            );
          },
        },
        {
          name: 'generate_private_note_name',
          title: 'Generate a private note name',
          description:
            'Return a random, unguessable note name. Anyone who knows a name can download its ciphertext, so private notes should use one of these.',
          inputSchema: NO_ARGS,
          annotations: { readOnlyHint: true },
          execute: async () => {
            const siteName = generateUnguessableSiteName();
            return textResult(
              JSON.stringify({
                siteName,
                url: `${siteUrl}${localePath(locale, `/${siteName}`)}`,
              }),
            );
          },
        },
      ],
      controller.signal,
    );
    return () => controller.abort();
  }, [locale, router]);

  return null;
}
