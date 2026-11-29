import {mkdtempSync, readFileSync, writeFileSync, rmSync, lstatSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve, join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {projectArtifactSbom} from './artifact-sbom.mjs';
import {requireCleanConsumerAudit} from './consumer-audit.mjs';

const [archiveArg, version, outputArg] = process.argv.slice(2);
if (!archiveArg || !version || !outputArg) throw Error('Expected CLI archive, version and output path');
const archive = resolve(archiveArg);
const output = resolve(outputArg);
const stat = lstatSync(archive);
if (!stat.isFile() || stat.size > 128 * 1024 * 1024) throw Error('Invalid CLI archive');
const integrity = 'sha512-' + createHash('sha512').update(readFileSync(archive)).digest('base64');
const cwd = mkdtempSync(join(tmpdir(), 'oajs-cli-sbom-'));
try {
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({name:'openadminjs-cli-sbom-fixture',version:'0.0.0',private:true,dependencies:{openadminjs:'file:' + archive}}));
  execFileSync('npm',['install','--package-lock-only','--ignore-scripts','--no-audit','--no-fund'],{cwd,stdio:'inherit',timeout:180000});
  if (process.env.OPENADMIN_RELEASE_SECURITY_GATE === 'true') requireCleanConsumerAudit(cwd);
  const raw = execFileSync('npm',['sbom','--package-lock-only','--omit=dev','--sbom-format=cyclonedx'],{cwd,encoding:'utf8',maxBuffer:32*1024*1024,timeout:120000});
  const bom = projectArtifactSbom(JSON.parse(raw),{name:'openadminjs',version,integrity});
  writeFileSync(output,JSON.stringify(bom,null,2)+'\n');
} finally {rmSync(cwd,{recursive:true,force:true});}
