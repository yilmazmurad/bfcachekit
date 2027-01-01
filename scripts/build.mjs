import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'tsup';

const shared = {
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  splitting: false,
  treeshake: true,
  target: 'es2022',
  outExtension({ format }) {
    return {
      js: format === 'cjs' ? '.cjs' : '.js',
    };
  },
};

await build({
  ...shared,
  entry: { index: 'src/index.ts' },
  clean: true,
});

await build({
  ...shared,
  entry: { react: 'src/react/index.ts' },
  clean: false,
  external: ['react'],
});

for (const file of ['dist/react.js', 'dist/react.cjs']) {
  const contents = await readFile(file, 'utf8');
  if (!contents.startsWith("'use client'") && !contents.startsWith('"use client"')) {
    await writeFile(file, `'use client';\n${contents}`);
  }
}
