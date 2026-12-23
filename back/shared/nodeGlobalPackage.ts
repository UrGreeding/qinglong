import fs from 'fs/promises';
import path from 'path';

const packageName = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i;

async function readJson(file: string): Promise<any> {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

/**
 * Reports a pnpm global dependency the way `pnpm ls -g` lists it
 * ("name version"), without starting pnpm. Each `pnpm ls -g` is a full Node
 * process (~80 MB) and boot checks every Node dependency, so reading the
 * global package directly removes that startup memory peak.
 *
 * Returns '' when the package is not a global dependency, and undefined when
 * the layout cannot be read with certainty; callers then fall back to pnpm.
 */
export async function nodeGlobalPackageInfo(
  name: string,
  pnpmHome = process.env.PNPM_HOME,
): Promise<string | undefined> {
  if (!pnpmHome || !packageName.test(name)) return undefined;
  try {
    const globalDir = path.join(pnpmHome, 'global');
    // pnpm keeps one directory per global layout version; only trust a single one.
    const layouts = (await fs.readdir(globalDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
      .map((entry) => path.join(globalDir, entry.name));
    if (layouts.length !== 1) return undefined;
    const root = layouts[0];
    let manifest: any;
    try {
      manifest = await readJson(path.join(root, 'package.json'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
      throw error;
    }
    const dependencies = manifest?.dependencies ?? {};
    if (!Object.prototype.hasOwnProperty.call(dependencies, name)) return '';
    let installed: any;
    try {
      installed = await readJson(
        path.join(root, 'node_modules', name, 'package.json'),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
      throw error;
    }
    // Aliases (npm:other@x) are listed differently by pnpm; let pnpm decide.
    if (installed?.name !== name || typeof installed.version !== 'string')
      return undefined;
    return `${name} ${installed.version}`;
  } catch {
    return undefined;
  }
}
