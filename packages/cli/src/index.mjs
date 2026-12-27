/** Programmatic API shared by the `bitakit` CLI and the project generator. */
export {
  addPlugin,
  addContribution,
  writeNewFiles,
  contributionKinds,
  reservedPluginNames,
  serverKinds,
} from './add.mjs';
export {
  agentRules,
  agentRulesBegin,
  agentRulesEnd,
  bitakitIdentity,
  claudeFileFor,
  projectAgentRules,
  refreshAgentRules,
} from './agent-rules.mjs';
export {
  appDevelopmentSkillPaths,
  bundledSkillFiles,
  publishingSkillPaths,
  publishingSkillSource,
  readSkillFiles,
  skillPaths,
  writeAppDevelopmentSkills,
  writePublishingSkills,
  writeSkill,
} from './agent-skill.mjs';
export { writePackageSkills } from './package-skills.mjs';
export { readSkillDefinition, readSkillFolder } from './skill-source.mjs';
export { buildPlugin } from './build.mjs';
export { doctor } from './doctor.mjs';
export {
  bitakitConfigFile,
  gitignoreBlock,
  initProject,
  nextConfigFile,
  nextConfigImport,
  viteConfigImport,
  wrapNextConfig,
} from './init.mjs';
export { findProject, findProjectRoot, packagePluginId } from './project.mjs';
export {
  createCatalogReader,
  createLoginClient,
  createPublishClient,
  defaultMarketplaceUrl,
  MarketplaceError,
} from './marketplace-client.mjs';
export { login, logout, marketplaceStatus, openDesk, whoami } from './login.mjs';
export { publish } from './publish.mjs';
export { pullPage } from './marketplace-pull.mjs';
export { formatInit, initMarketplacePage, pageScripts } from './marketplace-init.mjs';
export { formatShots, takeShots } from './marketplace-shots.mjs';
export { checkMarketplacePage, formatCheck, pageCheck } from './marketplace-check.mjs';
export {
  addJsonMembers,
  marketplaceMcpServer,
  mcpConfigFile,
  writeMcpConfig,
} from './mcp-config.mjs';
export {
  describePermissionRecord,
  describeProvides,
  isStarterProject,
  projectProvides,
  projectRecords,
  projectSort,
} from './plugin-provides.mjs';
export { pageDigest, pageOf, pagePlan } from './publish-page.mjs';
export {
  completeListing,
  marketplaceFolder,
  namedFiles,
  readMarketplaceFolder,
} from './publish-listing.mjs';
export { completeStarter } from './publish-starter.mjs';
export { applyTemplate, readTemplate, templateManifest, templateMismatch } from './template.mjs';
export {
  packStarter,
  readStarter,
  setupFile,
  starterArchiveFiles,
  starterFormat,
  starterKind,
  starterLimits,
  starterRefusal,
  starterText,
  unpackStarter,
} from './starter-archive.mjs';
export { appRoutes, catchAllRoute, serverRoute, serverRouteFor } from './routes.mjs';
// The code behind `bitakit setup`, for tools that install packages themselves.
export { describeGrants, setUpPackages } from './setup.mjs';
export { describeSlots, formatSlots } from './slots.mjs';
// The code behind `bitakit shell use`, for tools that choose a replaceable part themselves.
export { candidateName, chooseCandidate, framePart, plannedParts } from './shell.mjs';
export {
  actionFile,
  configFile,
  eventsFile,
  interceptorFile,
  pageFile,
  pluginFiles,
  remoteActionFile,
  sampleFiles,
  serverActionFile,
  serverInterceptorFile,
  serverServiceFile,
  serverTestFile,
  starterFiles,
  serviceFile,
  skillFile,
  themeFile,
  titleOf,
  pascalOf,
  validateName,
} from './templates.mjs';
