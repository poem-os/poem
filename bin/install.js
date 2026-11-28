#!/usr/bin/env node

/**
 * POEM Installer
 * Installs POEM (Prompt Orchestration and Engineering Method) into a user's project.
 *
 * Usage:
 *   npx poem-os install [options]
 *
 * Options:
 *   --core      Install only .poem-core/ (framework documents)
 *   --force     Skip overwrite prompts
 *   --verbose   Show detailed logging
 *   --help      Show this help message
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import * as readline from 'readline';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { runInit } from './commands/init.js';
import { runAddWorkflow, listWorkflows } from './commands/add-workflow.js';
import { runConfig } from './commands/config.js';

// Get the directory where this script is located
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
import { createRequire } from 'module';
const _require = createRequire(import.meta.url);
const VERSION = _require('../package.json').version;
const PACKAGE_ROOT = path.resolve(__dirname, '..');

// Directories to exclude during copy
const EXCLUDE_PATTERNS = [
  'node_modules',
  '.astro',
  '.git',
  '.DS_Store',
  'package-lock.json',
  'dev-workspace', // Issue #1: dev-workspace should only exist at project root during POEM development
];

// ============================================================================
// Node Version Check
// ============================================================================

function checkNodeVersion() {
  const nodeVersion = process.versions.node;
  const majorVersion = parseInt(nodeVersion.split('.')[0], 10);

  if (majorVersion < 22) {
    console.error(`\n❌ POEM requires Node.js 22.x or higher.`);
    console.error(`   Current version: ${nodeVersion}`);
    console.error(`   Please upgrade: https://nodejs.org/\n`);
    process.exit(1);
  }
}

// ============================================================================
// CLI Argument Parsing
// ============================================================================

function parseArgs() {
  const args = process.argv.slice(2);
  const command = args.find((arg) => !arg.startsWith('-')) || '';

  // Parse --port flag (supports both --port=XXXX and --port XXXX)
  let port = null;
  let list = false;
  let health = false;
  let cleanup = false;
  let workflow = null; // Story 1.10: --workflow flag

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    // Handle --port=XXXX format
    if (arg.startsWith('--port=')) {
      port = arg.substring(7);
    }
    // Handle --port XXXX format
    else if (arg === '--port' && i + 1 < args.length) {
      port = args[i + 1];
    }
    // Story 1.10: Handle --workflow=name format
    else if (arg.startsWith('--workflow=')) {
      workflow = arg.substring(11);
    }
    // Story 1.10: Handle --workflow name format
    else if (arg === '--workflow' && i + 1 < args.length) {
      workflow = args[i + 1];
    }
    // Handle --list flag
    else if (arg === '--list') {
      list = true;
    }
    // Handle --health flag
    else if (arg === '--health') {
      health = true;
    }
    // Handle --cleanup flag
    else if (arg === '--cleanup') {
      cleanup = true;
    }
  }

  return {
    command,
    flags: {
      core: args.includes('--core'),
      app: args.includes('--app'),
      force: args.includes('--force'),
      'skip-deps': args.includes('--skip-deps'),
      verbose: args.includes('--verbose') || args.includes('-v'),
      help: args.includes('--help') || args.includes('-h'),
      init: args.includes('--init'), // Story 1.10
      workflow, // Story 1.10
      port,
      list,
      health,
      cleanup,
      _: args, // Store all args for add-workflow command
    },
  };
}

function showHelp() {
  console.log(`
POEM CLI v${VERSION}
Prompt Orchestration and Engineering Method

Usage:
  npx poem-os <command> [options]

Commands:
  install         Install POEM into the current directory
  init            Create workspace folders (poem/config/, poem/shared/)
  add-workflow    Create workflow-specific folders
  list-workflows  List all existing workflows
  config          Configure POEM settings
  registry        Manage POEM installations registry

Install Options:
  --core          Install only .poem-core/ (framework documents)
  --init          Create workspace folders after installation
  --workflow=NAME Create workspace and add first workflow
  --force         Skip overwrite prompts (overwrite existing files)
  --verbose       Show detailed logging output
  --help, -h      Show this help message

Config Options:
  --list      Show current configuration
  --port XXXX Set server port permanently

Registry Options:
  --list      Show all POEM installations
  --health    Check installation health and update registry
  --cleanup   Remove missing installations from registry

Examples:
  npx poem-os install                  # Full installation
  npx poem-os install --core           # Install framework only
  npx poem-os init                     # Create workspace folders
  npx poem-os add-workflow my-flow     # Add a new workflow
  npx poem-os list-workflows           # List existing workflows
  npx poem-os config list              # View configuration
  npx poem-os config set port 8080     # Set port to 8080
  npx poem-os registry --list          # List all installations
  npx poem-os registry --health        # Check installation health
  npx poem-os registry --cleanup       # Clean up missing installations
`);
}

// ============================================================================
// Logging Utilities
// ============================================================================

let verboseMode = false;

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  gray: '\x1b[90m',
};

// Formatting helpers
function bold(text) {
  return `${colors.bold}${text}${colors.reset}`;
}

function cyan(text) {
  return `${colors.cyan}${text}${colors.reset}`;
}

function green(text) {
  return `${colors.green}${text}${colors.reset}`;
}

function yellow(text) {
  return `${colors.yellow}${text}${colors.reset}`;
}

function gray(text) {
  return `${colors.gray}${text}${colors.reset}`;
}

function dim(text) {
  return `${colors.dim}${text}${colors.reset}`;
}

// Helper to get visible length of string (without ANSI codes)
function visibleLength(str) {
  // Remove ANSI escape codes
  return str.replace(/\x1b\[[0-9;]*m/g, '').length;
}

// Helper to pad a line for the banner (63 chars wide content area)
function bannerLine(content) {
  const width = 63;
  const visLen = visibleLength(content);
  const padding = ' '.repeat(Math.max(0, width - visLen));
  return cyan('║') + content + padding + cyan('║');
}

function log(message) {
  console.log(message);
}

function logVerbose(message) {
  if (verboseMode) {
    console.log(`  [verbose] ${message}`);
  }
}

function logError(message, context = {}) {
  console.error(`\n❌ Error: ${message}`);
  if (context.path) {
    console.error(`   Path: ${context.path}`);
  }
  if (context.code) {
    console.error(`   Code: ${context.code}`);
  }
}

// ============================================================================
// Init Outcome Logger
// ============================================================================

/**
 * Logs directories created by runInit/runAddWorkflow
 * @param {Object|undefined} result - Return value from runInit/runAddWorkflow
 */
function logInitOutcome(result) {
  if (!result) return;

  // runInit and runAddWorkflow may return created directory info
  if (result.dirsCreated && Array.isArray(result.dirsCreated) && result.dirsCreated.length > 0) {
    log('   Directories created:');
    for (const dir of result.dirsCreated) {
      log(`     ${dir}`);
    }
  }
}

// ============================================================================
// Registry Display Utility
// ============================================================================

/**
 * Displays registered POEM installations with visual indicators for stale entries
 * @param {Array} installations - Array of installation objects from registry
 * @param {Function} logFn - Logging function to use (log or console.log)
 */
function displayRegistryInstallations(installations, logFn = log) {
  const allPorts = installations
    .filter(i => i.port !== null)
    .map(i => ({ port: i.port, id: i.id, path: i.path }))
    .sort((a, b) => a.port - b.port);

  if (allPorts.length === 0) {
    return;
  }

  logFn(`\n   Registered POEM installations:`);

  // Calculate max ID length for alignment
  const maxIdLen = Math.max(...allPorts.map(i => i.id.length));

  let hasStaleEntries = false;

  for (const { port, id, path: installPath } of allPorts) {
    const paddedId = id.padEnd(maxIdLen);

    // Check if installation directory still exists
    const poemCorePath = path.join(installPath, '.poem-core');
    const exists = existsSync(poemCorePath);

    if (!exists) {
      // Stale entry - use dim yellow color and indicator
      logFn(`   ${yellow(port)}  ${dim(paddedId)}  ${dim(installPath)} ${yellow('⚠')}`);
      hasStaleEntries = true;
    } else {
      // Valid entry - normal display
      logFn(`   ${port}  ${paddedId}  ${installPath}`);
    }
  }

  // Add helpful note if there are stale entries
  if (hasStaleEntries) {
    logFn(`   ${dim('(⚠ = installation directory not found)')}`);
  }
}

// ============================================================================
// Directory Copy Utility
// ============================================================================

/**
 * Recursively scans a directory and returns all file paths relative to root
 * @param {string} dir - Directory to scan
 * @param {string} root - Root directory for relative paths
 * @param {string[]} files - Accumulated file list
 * @returns {Promise<string[]>} - Array of relative file paths
 */
async function getAllFiles(dir, root = dir, files = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    // Skip excluded patterns
    if (EXCLUDE_PATTERNS.includes(entry.name)) {
      continue;
    }

    if (entry.isDirectory()) {
      await getAllFiles(fullPath, root, files);
    } else {
      // Store relative path from root
      const relativePath = path.relative(root, fullPath);
      files.push(relativePath);
    }
  }

  return files;
}

async function copyDirectory(src, dest, stats = { files: 0, dirs: 0, added: [], updated: [], skipped: [], unchanged: [] }, preservationContext = null, rootDest = null) {
  // rootDest tracks the top-level destination for relative path reporting
  if (!rootDest) rootDest = dest;
  // Create destination directory
  await fs.mkdir(dest, { recursive: true });
  stats.dirs++;

  const entries = await fs.readdir(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    // Check if should be excluded
    if (EXCLUDE_PATTERNS.includes(entry.name)) {
      logVerbose(`Skipping: ${entry.name}`);
      continue;
    }

    // Check preservation if context provided
    if (preservationContext) {
      const relativePath = path.relative(preservationContext.targetDir, destPath);
      const normalizedPath = relativePath.replace(/\\/g, '/');

      // Check if preserved by rules
      if (preservationContext.isPreserved(normalizedPath, preservationContext.rules)) {
        logVerbose(`Preserved: ${normalizedPath}`);
        stats.skipped.push(normalizedPath);
        continue;
      }

      // Check if user workflow
      if (preservationContext.isUserWorkflow(normalizedPath)) {
        logVerbose(`Preserved (user workflow): ${normalizedPath}`);
        stats.skipped.push(normalizedPath);
        continue;
      }
    }

    if (entry.isDirectory()) {
      await copyDirectory(srcPath, destPath, stats, preservationContext, rootDest);
    } else {
      // Compute relative path for tracking
      const trackPath = preservationContext
        ? path.relative(preservationContext.targetDir, destPath).replace(/\\/g, '/')
        : path.relative(rootDest, destPath).replace(/\\/g, '/');

      const fileExists = existsSync(destPath);

      if (fileExists) {
        // Compare content before writing — skip if identical
        const [srcContent, destContent] = await Promise.all([
          fs.readFile(srcPath),
          fs.readFile(destPath),
        ]);

        if (srcContent.equals(destContent)) {
          stats.unchanged.push(trackPath);
          logVerbose(`Unchanged: ${entry.name}`);
          continue;
        }

        await fs.copyFile(srcPath, destPath);
        stats.files++;
        stats.updated.push(trackPath);
        logVerbose(`Updated: ${entry.name}`);
      } else {
        await fs.copyFile(srcPath, destPath);
        stats.files++;
        stats.added.push(trackPath);
        logVerbose(`Added: ${entry.name}`);
      }
    }
  }

  return stats;
}

async function directoryExists(dirPath) {
  try {
    const stat = await fs.stat(dirPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

// ============================================================================
// Interactive Prompts
// ============================================================================

function prompt(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase());
    });
  });
}

/**
 * Gets list of existing workflows from filesystem and poem.yaml
 * @param {string} targetDir - Project root directory
 * @returns {Promise<{workflows: string[], currentWorkflow: string | null}>}
 */
async function getExistingWorkflows(targetDir) {
  const workflowsDir = path.join(targetDir, 'poem', 'workflows');
  const configFile = path.join(targetDir, 'poem', 'config', 'poem.yaml');

  let currentWorkflow = null;
  let workflows = [];

  // Check filesystem for workflow directories
  if (existsSync(workflowsDir)) {
    try {
      const entries = await fs.readdir(workflowsDir, { withFileTypes: true });
      workflows = entries
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name);
    } catch (error) {
      // Ignore errors reading workflow directory
    }
  }

  // Try to get current workflow from config
  if (existsSync(configFile)) {
    try {
      const yaml = await import('js-yaml');
      const configContent = await fs.readFile(configFile, 'utf-8');
      const config = yaml.load(configContent);
      currentWorkflow = config.currentWorkflow || null;
    } catch (error) {
      // Ignore config read errors
    }
  }

  return { workflows, currentWorkflow };
}

async function checkExistingInstallation(targetDir, flags) {
  const checks = [
    { path: path.join(targetDir, '.poem-core'), name: '.poem-core' },
    { path: path.join(targetDir, 'poem'), name: 'poem' },
    { path: path.join(targetDir, '.claude', 'commands', 'poem'), name: '.claude/commands/poem' },
  ];

  const existing = [];
  for (const check of checks) {
    if (await directoryExists(check.path)) {
      existing.push(check.name);
    }
  }

  if (existing.length === 0) {
    return 'install'; // Fresh install
  }

  if (flags.force) {
    log(`\n⚠️  Existing installation detected: ${existing.join(', ')}`);
    log('   Using --force: overwriting existing files.\n');
    return 'overwrite';
  }

  log(`\n⚠️  Existing installation detected: ${existing.join(', ')}`);
  const answer = await prompt(
    '   [O]verwrite, [M]erge (preserve poem/), or [C]ancel? '
  );

  switch (answer.charAt(0)) {
    case 'o':
      return 'overwrite';
    case 'm':
      return 'merge';
    case 'c':
    default:
      return 'cancel';
  }
}

// ============================================================================
// Installation Logic
// ============================================================================

async function installCore(targetDir, preservationContext = null) {
  const srcDir = path.join(PACKAGE_ROOT, 'packages', 'poem-core');
  const destDir = path.join(targetDir, '.poem-core');

  if (!(await directoryExists(srcDir))) {
    throw new Error(`Source directory not found: ${srcDir}`);
  }

  log(cyan('Installing .poem-core/') + dim(' (framework documents)...'));
  const stats = await copyDirectory(srcDir, destDir, { files: 0, dirs: 0, added: [], updated: [], skipped: [], unchanged: [] }, preservationContext);
  log(`   ${green('✓')} .poem-core/   ${bold(stats.updated.length)} updated, ${bold(stats.unchanged.length)} unchanged, ${bold(stats.added.length)} added, ${bold(stats.skipped.length)} skipped`);

  return stats;
}

// installApp removed — poem-app is deprecated (see docs/decisions/poem-app-deprecation.md)

async function createWorkspace(targetDir) {
  const workspaceDir = path.join(targetDir, 'poem');

  // Preserve existing workspace (aligned with preservation system)
  if (await directoryExists(workspaceDir)) {
    log(green('Preserving existing poem/ workspace...'));
    return { files: 0, dirs: 0, preserved: true };
  }

  log(cyan('Creating poem/ workspace...'));

  const subdirs = [
    'prompts',
    'schemas',
    'schemas/dictionaries',
    'mock-data',
    'mock-data/scenarios',
    'workflow-data',
    'config',
    'config/providers',
  ];

  for (const subdir of subdirs) {
    const dirPath = path.join(workspaceDir, subdir);
    await fs.mkdir(dirPath, { recursive: true });
    logVerbose(`Created: poem/${subdir}/`);
  }

  // Create default poem.yaml config file
  const configPath = path.join(workspaceDir, 'config', 'poem.yaml');
  const defaultConfig = `# POEM Configuration
# See documentation for available options

version: "${VERSION}"
workspace: ./poem

# Provider configurations
providers: []
`;

  await fs.writeFile(configPath, defaultConfig);
  logVerbose('Created: poem/config/poem.yaml');

  log(`   ${green('✓')} Created workspace with ${bold(subdirs.length)} directories`);

  return { files: 1, dirs: subdirs.length };
}

async function removeDirectory(dirPath) {
  try {
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch (error) {
    logVerbose(`Could not remove ${dirPath}: ${error.message}`);
  }
}

async function installCommands(targetDir) {
  const srcDir = path.join(PACKAGE_ROOT, 'packages', 'poem-core', 'commands');
  const destDir = path.join(targetDir, '.claude', 'commands', 'poem');

  // Check if source commands directory exists
  if (!(await directoryExists(srcDir))) {
    // Create empty directory structure if no commands exist yet
    log(cyan('Creating .claude/commands/poem/') + dim(' (slash commands)...'));
    const subdirs = ['agents', 'skills'];
    for (const subdir of subdirs) {
      const dirPath = path.join(destDir, subdir);
      await fs.mkdir(dirPath, { recursive: true });
      logVerbose(`Created: .claude/commands/poem/${subdir}/`);
    }
    log(`   ${green('✓')} Created slash command directories`);
    return { files: 0, dirs: subdirs.length, added: [], updated: [], skipped: [], unchanged: [] };
  }

  log(cyan('Installing .claude/commands/poem/') + dim(' (slash commands)...'));
  const stats = await copyDirectory(srcDir, destDir, { files: 0, dirs: 0, added: [], updated: [], skipped: [], unchanged: [] });
  log(`   ${green('✓')} .claude/commands/poem/   ${bold(stats.updated.length)} updated, ${bold(stats.unchanged.length)} unchanged, ${bold(stats.added.length)} added, ${bold(stats.skipped.length)} skipped`);

  return stats;
}

// promptForPort and configurePort removed — poem-app is deprecated

async function registerInstallation(targetDir, port) {
  const {
    readRegistry,
    writeRegistry,
    generateInstallationId,
    getGitBranch,
    getPoemVersion
  } = await import('./utils.js');

  // Read current registry
  const registry = await readRegistry();

  // Generate installation record
  const installPath = path.resolve(targetDir);
  const id = generateInstallationId(installPath);
  const gitBranch = await getGitBranch(installPath);
  const poemVersion = await getPoemVersion(PACKAGE_ROOT);

  // Determine mode: development if packages/poem-core/ exists (POEM source repo)
  const mode = existsSync(path.join(targetDir, 'packages', 'poem-core')) ? 'development' : 'production';

  // Check if installation already exists
  const existingIndex = registry.installations.findIndex(
    install => install.path === installPath
  );

  const now = new Date().toISOString();

  if (existingIndex >= 0) {
    // Update existing installation (preserve installedAt)
    const existing = registry.installations[existingIndex];
    registry.installations[existingIndex] = {
      ...existing,
      id,
      port,
      poemVersion,
      lastChecked: now,
      version: VERSION,
      mode,
      gitBranch,
      status: 'active',
      metadata: {
        lastServerRun: existing.metadata?.lastServerRun || null,
        workflowCount: existing.metadata?.workflowCount || 0,
        promptCount: existing.metadata?.promptCount || 0
      }
    };
  } else {
    // Create new installation
    const installation = {
      id,
      path: installPath,
      port,
      poemVersion,
      installedAt: now,
      lastChecked: now,
      version: VERSION,
      mode,
      currentWorkflow: null,
      gitBranch,
      status: 'active',
      metadata: {
        lastServerRun: null,
        workflowCount: 0,
        promptCount: 0
      }
    };
    registry.installations.push(installation);
  }

  // Write registry
  await writeRegistry(registry);

  log(`   ${green('✓')} Registered in ${dim('~/.poem/registry.json')}`);
}

// installDependencies removed — poem-app is deprecated

// ============================================================================
// Installation Analysis
// ============================================================================

/**
 * Analyzes what will be changed during installation
 * @param {string} sourceDir - Source directory (PACKAGE_ROOT)
 * @param {string} targetDir - Target directory (project root)
 * @param {string[]} preservationRules - Preservation rules from .poem-preserve
 * @param {boolean} shouldInstallCore - Whether to install .poem-core
 * @returns {Promise<Object>} - Analysis object with file lists
 */
async function analyzeInstallation(
  sourceDir,
  targetDir,
  preservationRules,
  shouldInstallCore = true
) {
  const { parsePreservationFile, isPreserved, isUserWorkflow } = await import('./preservation.js');
  const { readRegistry } = await import('./utils.js');

  // Track files by category for detailed reporting
  const coreFilesToUpdate = [];
  const preservedWorkspace = new Set();
  const preservedConfig = [];
  const preservedCustomWorkflows = [];
  const modifiedFiles = [];

  // Get registry for hash comparison
  const registry = await readRegistry();
  const installPath = path.resolve(targetDir);
  const existingInstall = registry.installations.find(i => i.path === installPath);
  const fileHashes = existingInstall?.metadata?.fileHashes || {};

  // Scan .poem-core files
  if (shouldInstallCore) {
    const coreSource = path.join(sourceDir, 'packages', 'poem-core');
    if (await directoryExists(coreSource)) {
      const coreFiles = await getAllFiles(coreSource);

      for (const file of coreFiles) {
        const targetPath = path.join('.poem-core', file);

        // Check if preserved by rules
        if (isPreserved(targetPath, preservationRules)) {
          // Don't track individual files in preserved folders
          continue;
        }

        // Check if user workflow
        if (isUserWorkflow(targetPath)) {
          preservedCustomWorkflows.push(targetPath);
          continue;
        }

        // File will be updated
        coreFilesToUpdate.push(targetPath);

        // Check if file was modified (hash mismatch)
        const targetFullPath = path.join(targetDir, targetPath);
        if (existsSync(targetFullPath)) {
          // TODO: Implement hash checking when registry tracks file hashes
          // For now, skip modification detection
        }
      }
    }
  }

  // Check for preserved workspace folders
  if (preservationRules.includes('poem/')) {
    preservedWorkspace.add('poem/');
  }
  if (preservationRules.includes('dev-workspace/')) {
    preservedWorkspace.add('dev-workspace/');
  }

  return {
    // Categorized updates
    coreFilesToUpdate,
    totalFilesToUpdate: coreFilesToUpdate.length,

    // Categorized preserved items
    preservedWorkspace: Array.from(preservedWorkspace),
    preservedConfig,
    preservedCustomWorkflows,

    // Legacy fields for compatibility
    filesToUpdate: [...coreFilesToUpdate],
    filesPreserved: [...preservedConfig, ...preservedCustomWorkflows],
    foldersPreserved: Array.from(preservedWorkspace),
    modifiedFiles,
  };
}

/**
 * Prompts user for confirmation before overwriting files
 * @param {Object} analysis - Analysis object from analyzeInstallation
 * @returns {Promise<boolean>} - True if user confirms, false if cancels
 */
async function promptInstallationConfirmation(analysis) {
  const {
    coreFilesToUpdate,
    totalFilesToUpdate,
    preservedWorkspace,
    preservedConfig,
    preservedCustomWorkflows,
    modifiedFiles,
  } = analysis;

  log('\n' + gray('─'.repeat(50)));
  log(bold('POEM Installation Summary:'));
  log(gray('─'.repeat(50)));

  // Updates section
  log('\n' + cyan('Updates:'));
  if (coreFilesToUpdate.length > 0) {
    log(`  ${cyan('.poem-core/')}    ${bold(coreFilesToUpdate.length)} files ${dim('(framework)')}`);
  }

  // Preserved section - only show if there are preserved items
  const hasPreservedItems =
    preservedWorkspace.length > 0 ||
    preservedConfig.length > 0 ||
    preservedCustomWorkflows.length > 0;

  if (hasPreservedItems) {
    log('\n' + green('Preserved:'));

    // Show workspace folders
    for (const workspace of preservedWorkspace) {
      log(`  ${green('✓')} ${workspace} ${dim('(workspace)')}`);
    }

    // Show config files
    for (const config of preservedConfig) {
      log(`  ${green('✓')} ${config} ${dim('(configuration)')}`);
    }

    // Show custom workflows
    if (preservedCustomWorkflows.length > 0) {
      log(`  ${green('✓')} ${preservedCustomWorkflows.length} custom workflows`);
    }
  }

  log('\n' + gray('─'.repeat(50)));

  // Show modified files warning if any
  if (modifiedFiles.length > 0) {
    log(`\n⚠️  ${modifiedFiles.length} file(s) were modified and will be overwritten:`);
    const toShow = modifiedFiles.slice(0, 10);
    for (const file of toShow) {
      log(`    - ${file}`);
    }
    if (modifiedFiles.length > 10) {
      log(`    ...and ${modifiedFiles.length - 10} more`);
    }
    log('');
  }

  const answer = await prompt(`\nContinue? [y/N]: `);

  return answer === 'y' || answer === 'yes';
}

// ============================================================================
// Agent Discovery
// ============================================================================

/**
 * Discovers installed agent .md files and returns them as slash command paths
 * @param {string} targetDir - Project root directory
 * @returns {Promise<string[]>} - Array of slash command paths (e.g. '/poem/agents/alex')
 */
async function discoverAgents(targetDir) {
  const agentsDir = path.join(targetDir, '.claude', 'commands', 'poem', 'agents');

  try {
    const entries = await fs.readdir(agentsDir);
    return entries
      .filter(f => f.endsWith('.md'))
      .map(f => `/poem/agents/${f.replace(/\.md$/, '')}`)
      .sort();
  } catch {
    return [];
  }
}

// ============================================================================
// Success Message
// ============================================================================

async function showSuccessMessage(results, targetDir, options = {}) {
  const {
    installedCore,
    createdWorkspace,
    installedCommands,
  } = results;
  const { skipInitStep = false } = options;

  log('\n' + green('✅ POEM installed successfully!') + '\n');

  log(bold('Installed:'));
  if (installedCore) {
    log(`  ${gray('├──')} ${cyan('.poem-core/')}           ${dim('(framework documents)')}`);
  }
  if (installedCommands) {
    log(`  ${gray('├──')} ${cyan('.claude/commands/poem/')} ${dim('(slash commands)')}`);
  }
  if (createdWorkspace) {
    log(`  ${gray('└──')} ${cyan('poem/')}                 ${dim('(your workspace)')}`);
  }

  // Dynamically discover installed agents
  const agentCommands = await discoverAgents(targetDir);

  log('\n' + bold('Slash Commands:'));
  if (agentCommands.length > 0) {
    for (const agent of agentCommands) {
      log(`  ${cyan(agent)}`);
    }
  } else {
    log(`  ${cyan('/poem/agents/prompt-engineer')}  ${dim('(default)')}`);
  }
  log(`  ${cyan('/poem/help')}                    - List all POEM commands`);

  log('\n' + bold('Next steps:'));

  // Gap #10: Only show init step if we won't be prompting interactively
  let stepNum = 1;
  if (!skipInitStep) {
    log(`  ${stepNum}. ` + cyan('poem-os init') + '              ' + dim('(create workspace folders)'));
    stepNum++;
  }

  log(`  ${stepNum}. In Claude Code: /poem/agents/penny`);

  log('\n' + bold('📝 POEM Agent Documentation') + '\n');
  log('   To help Claude understand POEM agents, view:');
  log('   ' + cyan('.poem-core/docs/claude-md-guide.md'));
  log('');
  log('   This file contains a ready-to-use section for your CLAUDE.md');

  log(`\nVersion: ${VERSION}`);
  log(`Location: ${targetDir}\n`);
}

// ============================================================================
// Command Handlers
// ============================================================================

async function handleInstall(flags) {
  const startTime = Date.now();

  // Determine what to install
  const shouldInstallCore = true;
  const shouldInstallCommands = true;

  // Print ASCII art banner
  log('');
  log(cyan('╔═══════════════════════════════════════════════════════════════╗'));
  log(bannerLine(''));
  log(bannerLine('  ' + bold('██████╗  ██████╗ ███████╗███╗   ███╗')));
  log(bannerLine('  ' + bold('██╔══██╗██╔═══██╗██╔════╝████╗ ████║')));
  log(bannerLine('  ' + bold('██████╔╝██║   ██║█████╗  ██╔████╔██║')));
  log(bannerLine('  ' + bold('██╔═══╝ ██║   ██║██╔══╝  ██║╚██╔╝██║')));
  log(bannerLine('  ' + bold('██║     ╚██████╔╝███████╗██║ ╚═╝ ██║')));
  log(bannerLine('  ' + bold('╚═╝      ╚═════╝ ╚══════╝╚═╝     ╚═╝')));
  log(bannerLine(''));
  log(bannerLine('   ' + dim('Prompt Orchestration & Engineering Method')));
  log(bannerLine('   ' + dim('v' + VERSION)));
  log(bannerLine(''));
  log(cyan('╚═══════════════════════════════════════════════════════════════╝'));
  log('');

  if (verboseMode) {
    log(dim('Verbose mode enabled') + '\n');
  }

  // Target is current working directory
  const targetDir = process.cwd();
  logVerbose(`Target directory: ${targetDir}`);
  logVerbose(`Package root: ${PACKAGE_ROOT}`);

  try {
    // Detect existing installation
    const hasCore = await directoryExists(path.join(targetDir, '.poem-core'));
    const hasLegacyApp = await directoryExists(path.join(targetDir, '.poem-app'));
    const isReinstallation = hasCore;

    // Gap #4: Read installed version for delta display
    let installedVersion = null;
    if (isReinstallation) {
      try {
        // Try .poem-core/package.json first, then legacy .poem-app/package.json
        const corePkgPath = path.join(targetDir, '.poem-core', 'package.json');
        const corePkg = JSON.parse(await fs.readFile(corePkgPath, 'utf-8'));
        installedVersion = corePkg.version || null;
      } catch {
        try {
          const appPkgPath = path.join(targetDir, '.poem-app', 'package.json');
          const appPkg = JSON.parse(await fs.readFile(appPkgPath, 'utf-8'));
          installedVersion = appPkg.version || null;
        } catch {
          // No existing package.json, skip version delta
        }
      }
    }

    // Prepare preservation context for reinstallation
    let preservationContext = null;
    if (isReinstallation && !flags.force) {
      // CRITICAL: Create/migrate .poem-preserve FIRST
      // This ensures preservation rules are available during analysis
      const { createPreservationFile, parsePreservationFile, isPreserved, isUserWorkflow } = await import('./preservation.js');
      const preserveResult = await createPreservationFile(targetDir);

      // Gap #7: Log preservation file migration status
      if (preserveResult.migrated) {
        log(`   .poem-preserve: migrated (added ${preserveResult.missingRules.length} new default rules)`);
      }

      // Reinstallation: Use preservation system with confirmation prompt
      const preservationRules = await parsePreservationFile(targetDir);

      // Run installation analysis
      const analysis = await analyzeInstallation(
        PACKAGE_ROOT,
        targetDir,
        preservationRules,
        shouldInstallCore
      );

      // Show NEW preservation-aware confirmation prompt
      const confirmed = await promptInstallationConfirmation(analysis);

      if (!confirmed) {
        log('\nInstallation cancelled.\n');
        process.exit(0);
      }

      // Create preservation context for file copying
      preservationContext = {
        targetDir,
        rules: preservationRules,
        isPreserved,
        isUserWorkflow,
      };
    } else if (isReinstallation && flags.force) {
      // Force mode: Skip prompts, show warning
      log(`\n⚠️  Existing installation detected (--force mode)`);
      log('   Overwriting without confirmation...\n');
    }

    // Gap #3: Declare install mode
    if (!isReinstallation) {
      log(bold('Mode:') + ' Fresh install');
    } else if (flags.force) {
      log(bold('Mode:') + ' Update — overwriting existing files');
    } else if (preservationContext) {
      log(bold('Mode:') + ' Update — merging (preserving user files)');
    } else {
      log(bold('Mode:') + ' Update — overwriting existing files');
    }

    // Gap #4: Show version delta on update
    if (isReinstallation) {
      if (installedVersion && installedVersion !== VERSION) {
        log(`Updating poem-os: ${installedVersion} → ${VERSION}`);
      } else if (installedVersion) {
        log(`Reinstalling poem-os: ${VERSION} (same version)`);
      } else {
        log(`Installing poem-os: ${VERSION}`);
      }
    }

    log(''); // blank line before installation steps

    // Perform installation
    const results = {
      installedCore: false,
      createdWorkspace: false,
      installedCommands: false,
    };

    // Collect all per-file stats for post-install reporting
    const allStats = { added: [], updated: [], skipped: [], unchanged: [] };

    if (shouldInstallCore) {
      const coreStats = await installCore(targetDir, preservationContext);
      results.installedCore = true;
      allStats.added.push(...coreStats.added);
      allStats.updated.push(...coreStats.updated);
      allStats.skipped.push(...coreStats.skipped);
      allStats.unchanged.push(...coreStats.unchanged);
    }

    if (shouldInstallCommands) {
      const cmdStats = await installCommands(targetDir);
      results.installedCommands = true;
      allStats.added.push(...cmdStats.added);
      allStats.updated.push(...cmdStats.updated);
      allStats.skipped.push(...cmdStats.skipped);
      allStats.unchanged.push(...cmdStats.unchanged);
    }

    // Story 1.10: Bare installation - workspace creation removed
    // Workspace creation moved to `poem-os init` command
    // if (shouldCreateWorkspace) {
    //   await createWorkspace(targetDir);
    //   results.createdWorkspace = true;
    // }

    // Create preservation file for fresh installs
    // (For reinstallations, it was already created/migrated before analysis)
    if (!isReinstallation) {
      const { createPreservationFile } = await import('./preservation.js');
      const preserveResult = await createPreservationFile(targetDir);
      if (preserveResult.created) {
        log(cyan('Creating .poem-preserve') + dim(' (preservation rules)...'));
        log(`   .poem-preserve: created with default rules`);
        results.createdPreservationFile = true;
      } else if (preserveResult.migrated) {
        log(`   .poem-preserve: migrated (added ${preserveResult.missingRules.length} new default rules)`);
      } else if (preserveResult.reason === 'already_exists') {
        log(`   .poem-preserve: unchanged`);
      }
    }

    // Register installation in ~/.poem/registry.json (no port — poem-app is deprecated)
    await registerInstallation(targetDir, null);

    // Legacy cleanup: offer to remove .poem-app if it exists from a previous installation
    if (hasLegacyApp) {
      log('\n' + yellow('⚠️  Legacy .poem-app/ directory detected.'));
      log(dim('   poem-app has been deprecated in favour of Agent Workflow Builder (AWB).'));
      log(dim('   This directory is no longer needed and can be safely removed.\n'));

      if (process.stdin.isTTY && !flags.force) {
        const shouldRemove = await prompt(
          '   Remove .poem-app/? [y/N]: '
        );

        if (shouldRemove.toLowerCase() === 'y' || shouldRemove.toLowerCase() === 'yes') {
          await removeDirectory(path.join(targetDir, '.poem-app'));
          log(`   ${green('✓')} Removed .poem-app/`);
        } else {
          log(dim('   Kept .poem-app/ — you can remove it manually later: rm -rf .poem-app'));
        }
      } else if (flags.force) {
        await removeDirectory(path.join(targetDir, '.poem-app'));
        log(`   ${green('✓')} Removed .poem-app/ (--force)`);
      }
    }

    // Gap #5: Preservation audit trail
    if (allStats.skipped.length > 0) {
      log('\n' + bold('Preserved (user files protected):'));
      for (const file of allStats.skipped) {
        log(`    ${file}`);
      }
    } else if (isReinstallation) {
      log('\n  No user files were in the preservation zone');
    }

    // Gap #8: Post-install updated files
    if (allStats.updated.length > 0) {
      log('\n' + bold('Files updated:'));
      for (const file of allStats.updated) {
        log(`    ${file}`);
      }
    }

    // Store stats in results for showSuccessMessage
    results.allStats = allStats;

    // Calculate elapsed time
    const elapsed = Date.now() - startTime;
    logVerbose(`Installation completed in ${elapsed}ms`);

    // Story 1.10: Handle --init and --workflow flags
    if (flags.workflow) {
      // --workflow implies --init (create workspace first)
      log('\n' + cyan('Running workspace initialization...'));
      const initResult = await runInit(targetDir);
      logInitOutcome(initResult);
      log(cyan('Creating workflow...'));
      const wfResult = await runAddWorkflow(targetDir, flags.workflow);
      logInitOutcome(wfResult);
      results.createdWorkspace = true;
    } else if (flags.init) {
      log('\n' + cyan('Running workspace initialization...'));
      const initResult = await runInit(targetDir);
      logInitOutcome(initResult);
      results.createdWorkspace = true;
    }

    // Gap #10: Determine if interactive prompts will follow (to avoid duplicate init prompt)
    const willShowInteractivePrompts = !flags.init && !flags.workflow && process.stdin.isTTY;

    // Show success message
    await showSuccessMessage(results, targetDir, { skipInitStep: willShowInteractivePrompts });

    // Interactive prompts for workspace setup (only for bare installations in TTY mode)
    if (willShowInteractivePrompts) {
      log(''); // Blank line before prompts

      // Prompt 1: Initialize workspace
      const shouldInit = await prompt(
        'Would you like to ' + cyan('initialize your workspace') + ' now?\n' +
        dim('  (Creates poem/config/ and poem/shared/ folders for your prompts and schemas)') + '\n' +
        '  [y/N]: '
      );

      if (shouldInit.toLowerCase() === 'y' || shouldInit.toLowerCase() === 'yes') {
        log(''); // Blank line
        log(cyan('Initializing workspace...'));
        await runInit(targetDir);
        results.createdWorkspace = true;

        // Check for existing workflows
        const { workflows, currentWorkflow } = await getExistingWorkflows(targetDir);

        // Show existing workflows if any
        if (workflows.length > 0) {
          log('\n' + bold('📁 Existing workflows:'));
          workflows.forEach((wf, idx) => {
            const marker = wf === currentWorkflow ? ' ' + green('✓ (current)') : '';
            log(`  ${idx + 1}. ${wf}${marker}`);
          });
        }

        // Prompt 2: Add workflow (text changes based on whether workflows exist)
        const workflowPromptText = workflows.length > 0
          ? '\nWould you like to ' + cyan('add another workflow') + ' now?\n'
          : '\nWould you like to ' + cyan('add your first workflow') + ' now?\n';

        const shouldAddWorkflow = await prompt(
          workflowPromptText +
          dim('  (Creates workflow-specific folders: prompts/, schemas/, mock-data/, workflow-state/)') + '\n' +
          '  [y/N]: '
        );

        if (shouldAddWorkflow.toLowerCase() === 'y' || shouldAddWorkflow.toLowerCase() === 'yes') {
          const workflowName = await prompt(
            '\n' + cyan('Workflow name') + dim(' (alphanumeric, dash, underscore only)') + ': '
          );

          if (workflowName.trim()) {
            log(''); // Blank line
            log(cyan(`Creating workflow '${workflowName.trim()}'...`));
            await runAddWorkflow(targetDir, workflowName.trim());
          } else {
            log(yellow('\n⚠️  Skipped: No workflow name provided.'));
            log(dim('   You can add workflows later with: ') + cyan('poem-os add-workflow <name>'));
          }
        } else {
          log(dim('\nSkipped workflow creation. Add workflows later with: ') + cyan('poem-os add-workflow <name>'));
        }

        // Final reminder about CLAUDE.md documentation (Story 1.12)
        log('\n' + dim('━'.repeat(60)));
        log('\n' + bold('📝 Don\'t forget!') + ' To help Claude Code understand POEM agents:');
        log('   View: ' + cyan('.poem-core/docs/claude-md-guide.md'));
        log('   Copy the agent section into your project\'s ' + cyan('CLAUDE.md'));
        log(dim('\n━'.repeat(60)));
      } else {
        log(dim('\nSkipped workspace initialization. Run later with: ') + cyan('poem-os init'));
      }

      log(''); // Final blank line
    }
  } catch (error) {
    logError(error.message, { path: error.path, code: error.code });
    process.exit(1);
  }
}

async function handleInit(flags) {
  const targetDir = process.cwd();

  // Parse flags for init command
  const options = {
    skipCentralPath: flags['skip-central-path'] || false
  };

  try {
    await runInit(targetDir, options);
  } catch (error) {
    console.error('\n❌ Failed to initialize workspace:', error.message);
    process.exit(1);
  }
}

async function handleAddWorkflow(flags) {
  const targetDir = process.cwd();
  const workflowName = flags._[1]; // Get workflow name from arguments

  if (!workflowName) {
    console.error('\n❌ Workflow name required.');
    console.error('   Usage: poem-os add-workflow <name>');
    console.error('');
    console.error('   Example: poem-os add-workflow youtube-launch');
    console.error('   Creates:');
    console.error('     - poem/workflows/youtube-launch/prompts/');
    console.error('     - poem/workflows/youtube-launch/schemas/');
    console.error('     - poem/workflows/youtube-launch/mock-data/');
    console.error('     - poem/workflows/youtube-launch/workflow-state/');
    console.error('');
    console.error('   List existing workflows: poem-os list-workflows\n');
    process.exit(1);
  }

  try {
    await runAddWorkflow(targetDir, workflowName);
  } catch (error) {
    console.error('\n❌ Failed to add workflow:', error.message);
    process.exit(1);
  }
}

async function handleListWorkflows(flags) {
  const targetDir = process.cwd();

  try {
    await listWorkflows(targetDir);
  } catch (error) {
    console.error('\n❌ Failed to list workflows:', error.message);
    process.exit(1);
  }
}

// handleStart removed — poem-app is deprecated (see docs/decisions/poem-app-deprecation.md)

async function handleConfig(flags) {
  const targetDir = process.cwd();

  // Parse subcommand and arguments
  // poem-os config <subcommand> [args...]
  const args = flags._;
  const subcommand = args[1]; // args[0] is 'config'
  const subcommandArgs = args.slice(2);

  try {
    await runConfig(targetDir, subcommand, subcommandArgs);
  } catch (error) {
    console.error('\n❌ Failed to run config command:', error.message);
    process.exit(1);
  }
}

async function handleMigrateConfig(flags) {
  const targetDir = process.cwd();

  try {
    const { runMigration } = await import('./commands/migrate-config.js');
    await runMigration(targetDir);
  } catch (error) {
    console.error('\n❌ Failed to migrate config:', error.message);
    process.exit(1);
  }
}

async function handleRegistry(flags) {
  const { readRegistry, writeRegistry, generateInstallationId, getGitBranch } = await import('./utils.js');

  // Handle --list flag (show all installations)
  if (flags.list) {
    const registry = await readRegistry();

    log('\n📋 POEM Installation Registry\n');
    log(`Registry version: ${registry.version}`);
    log(`Location: ~/.poem/registry.json`);
    log(`Total installations: ${registry.installations.length}\n`);

    if (registry.installations.length === 0) {
      log('No installations found.\n');
      process.exit(0);
    }

    // Sort by status (active first) then by lastChecked
    const sorted = [...registry.installations].sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      return b.lastChecked.localeCompare(a.lastChecked);
    });

    for (const install of sorted) {
      const statusIcon = {
        active: '✓',
        inactive: '○',
        stale: '⚠',
        missing: '✗'
      }[install.status] || '?';

      log(`${statusIcon} [${install.id}] ${install.status.toUpperCase()}`);
      log(`  Path: ${install.path}`);
      log(`  Port: ${install.port !== null ? install.port : 'not configured'}`);
      log(`  Version: ${install.version}`);
      log(`  Mode: ${install.mode}`);
      if (install.gitBranch) {
        log(`  Branch: ${install.gitBranch}`);
      }
      log(`  Installed: ${new Date(install.installedAt).toLocaleString()}`);
      log(`  Last checked: ${new Date(install.lastChecked).toLocaleString()}`);
      log('');
    }

    process.exit(0);
  }

  // Handle --health flag (check and update installation status)
  if (flags.health) {
    const registry = await readRegistry();

    log('\n🏥 Checking installation health...\n');

    let updated = false;
    for (const install of registry.installations) {
      // Check if installation directory exists
      const poemCoreDir = path.join(install.path, '.poem-core');
      const exists = existsSync(poemCoreDir);

      // Check git branch (may have changed)
      const gitBranch = await getGitBranch(install.path);

      let newStatus = install.status;
      if (!exists) {
        newStatus = 'missing';
      } else if (install.status === 'missing') {
        newStatus = 'active'; // Directory exists again
      }

      // Update if status or branch changed
      if (newStatus !== install.status || gitBranch !== install.gitBranch) {
        install.status = newStatus;
        install.gitBranch = gitBranch;
        install.lastChecked = new Date().toISOString();
        updated = true;

        const statusIcon = {
          active: '✓',
          inactive: '○',
          stale: '⚠',
          missing: '✗'
        }[newStatus] || '?';

        log(`${statusIcon} [${install.id}] ${newStatus.toUpperCase()}`);
        log(`  Path: ${install.path}`);
        log('');
      }
    }

    if (updated) {
      await writeRegistry(registry);
      log('✅ Registry updated\n');
    } else {
      log('✅ All installations are up to date\n');
    }

    process.exit(0);
  }

  // Handle --cleanup flag (remove stale/missing installations)
  if (flags.cleanup) {
    const registry = await readRegistry();

    log('\n🧹 Cleaning up registry...\n');

    const before = registry.installations.length;
    registry.installations = registry.installations.filter(install => {
      if (install.status === 'missing') {
        log(`✗ Removing [${install.id}] ${install.path} (missing)`);
        return false;
      }
      return true;
    });

    const removed = before - registry.installations.length;

    if (removed > 0) {
      await writeRegistry(registry);
      log(`\n✅ Removed ${removed} installation(s)\n`);
    } else {
      log('✅ No installations to remove\n');
    }

    process.exit(0);
  }

  // No valid flags provided
  console.error('\n❌ Invalid usage.');
  console.error('   Usage: npx poem-os registry --list | --health | --cleanup\n');
  process.exit(1);
}

// ============================================================================
// Main Entry Point
// ============================================================================

async function main() {
  // Check Node.js version first
  checkNodeVersion();

  // Parse command line arguments
  const { command, flags } = parseArgs();
  verboseMode = flags.verbose;

  // Show help if requested
  if (flags.help) {
    showHelp();
    process.exit(0);
  }

  // Default to 'install' if no command provided
  const cmd = command || 'install';

  // Route to command handlers
  switch (cmd) {
    case 'install':
      await handleInstall(flags);
      break;
    case 'init':
      await handleInit(flags);
      break;
    case 'add-workflow':
      await handleAddWorkflow(flags);
      break;
    case 'list-workflows':
      await handleListWorkflows(flags);
      break;
    case 'start':
      console.error('\n❌ The "start" command has been removed.');
      console.error('   poem-app has been deprecated in favour of Agent Workflow Builder (AWB).');
      console.error('   See docs/decisions/poem-app-deprecation.md for details.\n');
      process.exit(1);
      break;
    case 'config':
      await handleConfig(flags);
      break;
    case 'migrate-config':
      await handleMigrateConfig(flags);
      break;
    case 'registry':
      await handleRegistry(flags);
      break;
    default:
      console.error(`\n❌ Unknown command: ${cmd}`);
      console.error('   Run "npx poem-os --help" for usage information.\n');
      process.exit(1);
  }
}

// Exported for testing
export { copyDirectory, discoverAgents, showSuccessMessage, checkExistingInstallation, directoryExists };

// Run main (skip when imported as a module for testing)
const isDirectRun = process.argv[1] && (
  process.argv[1].endsWith('/install.js') ||
  process.argv[1].endsWith('\\install.js') ||
  process.argv[1].endsWith('/poem-os')
);

if (isDirectRun) {
  main();
}
