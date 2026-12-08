import { describe, it, expect } from "vitest";
import {
	generateWorkflowCode,
	validateForCodeGeneration,
} from "./code-generator";
import type {
	WorkflowNode,
	WorkflowEdge,
	WorkflowMetadata,
	NLSNodeConfig,
	GeneratePdfNodeConfig,
} from "./types";

// Helper to create a basic node
const createNode = (
	overrides: Partial<WorkflowNode> & { id: string; type: WorkflowNode["type"] },
): WorkflowNode => ({
	title: overrides.type,
	description: "",
	roles: [],
	config: {},
	position: { x: 0, y: 0 },
	groupId: null,
	staleTimeout: null,
	...overrides,
});

// Helper to create an edge
const createEdge = (
	from: string,
	to: string,
	overrides?: Partial<WorkflowEdge>,
): WorkflowEdge => ({
	id: `edge-${from}-${to}`,
	from,
	to,
	label: null,
	...overrides,
});

describe("validateForCodeGeneration", () => {
	it("should return valid for a complete workflow", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form", type: "Form", title: "Formulario" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];

		const result = validateForCodeGeneration(nodes, edges);
		expect(result.valid).toBe(true);
		expect(result.errors).toHaveLength(0);
	});

	it("should return error when no Start node exists", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "form", type: "Form", title: "Formulario" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("form", "end")];

		const result = validateForCodeGeneration(nodes, edges);
		expect(result.valid).toBe(false);
		expect(result.errors).toContain("Workflow must have a Start node");
	});

	it("should return error when multiple Start nodes exist", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start1", type: "Start", title: "Inicio 1" }),
			createNode({ id: "start2", type: "Start", title: "Inicio 2" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start1", "end"),
			createEdge("start2", "end"),
		];

		const result = validateForCodeGeneration(nodes, edges);
		expect(result.valid).toBe(false);
		expect(result.errors).toContain("Workflow can only have one Start node");
	});

	it("should return error when no End or Reject node exists", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form", type: "Form", title: "Formulario" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "form")];

		const result = validateForCodeGeneration(nodes, edges);
		expect(result.valid).toBe(false);
		expect(result.errors).toContain(
			"Workflow must have at least one End or Reject node",
		);
	});

	it("should detect nodes without outgoing connections", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form", type: "Form", title: "Formulario" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		// Form has no outgoing edge
		const edges: WorkflowEdge[] = [createEdge("start", "form")];

		const result = validateForCodeGeneration(nodes, edges);
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.includes("without outgoing"))).toBe(
			true,
		);
	});

	it("should detect nodes without incoming connections", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form", type: "Form", title: "Formulario" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		// Form is not connected from Start
		const edges: WorkflowEdge[] = [
			createEdge("start", "end"),
			createEdge("form", "end"),
		];

		const result = validateForCodeGeneration(nodes, edges);
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.includes("without incoming"))).toBe(
			true,
		);
	});
});

describe("generateWorkflowCode", () => {
	it("should generate code for a simple workflow", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("class GeneratedWorkflow");
		expect(result.code).toContain("extends WorkflowEntrypoint");
		expect(result.code).toContain("async run(");
		expect(result.code).toContain("return { success: true");
	});

	it("should generate Form step code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos Personales",
				roles: ["client"],
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("step.waitForEvent");
		expect(result.code).toContain("form-submission-datos-personales");
		expect(result.code).toContain("client");
		expect(result.code).toContain('"datos-personales"');
	});

	it("should use real UUID formId when set in node config", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos Personales",
				roles: ["client"],
				config: { formId: "550e8400-e29b-41d4-a716-446655440000" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// formId is now included in the comment to ensure checksum changes when form changes
		expect(result.code).toContain("step.waitForEvent");
		expect(result.code).toContain('"datos-personales"');
		expect(result.code).toContain("form: 550e8400-e29b-41d4-a716-446655440000");
	});

	it("should use slugified title as step name for Form nodes", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos Personales",
				roles: [],
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// Step name is slugified title (no formId in generated code)
		expect(result.code).toContain("step.waitForEvent");
		expect(result.code).toContain('"datos-personales"');
	});

	it("should generate waitForEvent for Form when formVersion is set in config", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos Personales",
				roles: ["client"],
				config: {
					formId: "550e8400-e29b-41d4-a716-446655440000",
					formVersion: 3,
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// formId and formVersion are included in comment for change detection
		expect(result.code).toContain("step.waitForEvent");
		expect(result.code).toContain("form-submission-datos-personales");
		expect(result.code).toContain(
			"form: 550e8400-e29b-41d4-a716-446655440000 v3",
		);
	});

	it("should omit formVersion from comment when not set in node config", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos Personales",
				roles: ["client"],
				config: { formId: "550e8400-e29b-41d4-a716-446655440000" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// formId present, but no version suffix
		expect(result.code).toContain("form: 550e8400-e29b-41d4-a716-446655440000");
		expect(result.code).not.toContain(" v");
	});

	it("should generate API step code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "api",
				type: "API",
				title: "Verify Credit",
				config: {
					endpoint: "https://api.example.com/credit",
					method: "POST",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "api"),
			createEdge("api", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain('step.do("verify-credit"');
		expect(result.code).toContain('fetch("https://api.example.com/credit"');
		expect(result.code).toContain('method: "POST"');
	});

	it("should generate API step with retries", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "api",
				type: "API",
				title: "API Call",
				config: {
					endpoint: "/api/test",
					method: "GET",
					failureHandling: {
						onFailure: "retry",
						maxRetries: 3,
						retryCount: 0,
						cacheStrategy: "always-execute",
						timeout: 30000,
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "api"),
			createEdge("api", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// Config must come BEFORE the callback (Cloudflare Workflows requirement)
		expect(result.code).toContain("retries:");
		expect(result.code).toContain("limit: 3");
		expect(result.code).toContain('timeout: "30 seconds"');
		// Verify config appears before the api-call step callback.
		// step.do("api-call", { retries: {...}, ... }, async () => { ... })
		const stepDoApiIdx = result.code.indexOf('step.do("api-call"');
		const configIdx = result.code.indexOf("retries:", stepDoApiIdx);
		const callbackIdx = result.code.indexOf("async () => {", stepDoApiIdx);
		expect(configIdx).toBeGreaterThan(-1);
		expect(configIdx).toBeLessThan(callbackIdx);
	});

	it("should generate Challenge (waitForEvent) step code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Manual Approval",
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 48, unit: "hours" },
					deliveryMethod: "email",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end", { fromPort: "top" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("await waitForEventDurable(");
		expect(result.code).toContain('"manual-approval"');
		// "Manual Approval" → alias "manualApproval"; rawVar = "_manualApprovalEvt"
		expect(result.code).toContain("let _manualApprovalEvt: unknown = null;");
		expect(result.code).toContain(
			"_manualApprovalEvt = await waitForEventDurable(",
		);
		expect(result.code).not.toContain("const manualApproval");
		expect(result.code).toContain('"acceptance"');
		expect(result.code).toContain('"48 hours"');
	});

	it("should generate Promotion (waitForEvent) step code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "promo",
				type: "Promotion",
				title: "Seleccionar promo",
				roles: ["seller"],
				config: {},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "promo"),
			createEdge("promo", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("await waitForEventDurable(");
		expect(result.code).toContain('"promotion_selection"');
		expect(result.code).toContain('"seleccionar-promo"');
		// "Seleccionar promo" → alias "seleccionarPromo"; rawVar = "_seleccionarPromoEvt"
		expect(result.code).toContain("let _seleccionarPromoEvt: unknown = null;");
		expect(result.code).toContain("// Promotion: Seleccionar promo (roles:");
		// hoisted output variable uses the alias "seleccionarPromo"
		expect(result.code).toContain(
			"seleccionarPromo = (_seleccionarPromoEvt === null)",
		);
		expect(result.code).toContain("netLoanAmount:");
		expect(result.code).toContain("financedAmount:");
		expect(result.code).toContain("maxInterestRate:");
		expect(result.code).toContain("minInterestRate:");
		expect(result.code).toContain("loanTemplateNumber:");
	});

	it("should generate Decision branching code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Verificar Monto",
				config: { condition: "amount > 1000" },
			}),
			createNode({ id: "end-yes", type: "End", title: "Aprobado" }),
			createNode({ id: "end-no", type: "Reject", title: "Rechazado" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "end-yes", { fromPort: "top" }),
			createEdge("decision", "end-no", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("if (amount > 1000)");
		expect(result.code).toContain("return { success: true");
		expect(result.code).toContain("return { success: false");
	});

	it("should expand ${nodeId.prop} variable references in Decision conditions to valid JS", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "node-1773093521695",
				type: "API",
				title: "Pokemon available",
				config: {
					url: "https://pokeapi.co/api/v2/pokemon",
					method: "GET",
					outputSchema: {
						properties: [{ name: "count", type: "number", required: true }],
					},
				},
			}),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Hay resultados",
				config: { condition: "${node-1773093521695.count} > 0" },
			}),
			createNode({ id: "end-yes", type: "End", title: "Hay pokémon" }),
			createNode({ id: "end-no", type: "Reject", title: "Sin resultados" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "node-1773093521695"),
			createEdge("node-1773093521695", "decision"),
			createEdge("decision", "end-yes", { fromPort: "top" }),
			createEdge("decision", "end-no", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		// Variable reference should be expanded to valid JS using the camelCase
		// alias, with optional chaining so a response missing "count" evaluates
		// to falsy/undefined instead of throwing.
		expect(result.code).toContain("if (pokemonAvailable?.count > 0)");
		// The original template syntax must NOT appear in generated code
		expect(result.code).not.toContain("${node-1773093521695.count}");
		// The API node is referenced from a Decision condition that lives
		// outside the API node's own try/catch block (wrapWithErrorHandler
		// wraps every API/Form/Transform/etc. node individually), so its
		// output variable must be hoisted — otherwise this Decision would
		// throw "ReferenceError: pokemonAvailable is not defined" at runtime.
		expect(result.code).toContain(
			"let pokemonAvailable: Record<string, unknown> | undefined = undefined;",
		);
		expect(result.code).toContain("pokemonAvailable = await step.do(");
		expect(result.code).not.toMatch(
			/const pokemonAvailable\s*=\s*await step\.do/,
		);
	});

	it("expands a deep nested path in a Decision condition with optional chaining at every hop", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "node-1773093521696",
				type: "API",
				title: "Verify Owner",
				config: {
					url: "https://estated.com",
					method: "GET",
					outputSchema: {
						properties: [{ name: "owner", type: "object" }],
					},
				},
			}),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Has owner name",
				config: {
					condition: "${node-1773093521696.owner.name} !== ''",
				},
			}),
			createNode({ id: "end-yes", type: "End", title: "Si" }),
			createNode({ id: "end-no", type: "Reject", title: "No" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "node-1773093521696"),
			createEdge("node-1773093521696", "decision"),
			createEdge("decision", "end-yes", { fromPort: "top" }),
			createEdge("decision", "end-no", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		// A response missing "owner" (e.g. Estated returned no data) should
		// make the condition evaluate to falsy instead of throwing.
		expect(result.code).toContain("if (verifyOwner?.owner?.name !== '') {");
	});

	it("should always capture step result for API nodes (response is always visible in cases UI)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "node-api",
				type: "API",
				title: "Call API",
				config: { url: "https://example.com", method: "GET" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "node-api"),
			createEdge("node-api", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// API nodes ALWAYS capture result so it's visible in the cases UI
		// variable name is the camelCase alias derived from title "Call API" → "callApi"
		expect(result.code).toContain("const callApi =");
		expect(result.code).toContain("await step.do(");
	});

	it("should generate Transform step code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Calcular Total",
				config: { code: "const total = items.reduce((a, b) => a + b, 0);" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "transform"),
			createEdge("transform", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain('step.do("calcular-total"');
		expect(result.code).toContain("items.reduce((a, b) => a + b, 0)");
	});

	it("should generate Checkpoint step code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "checkpoint",
				type: "Checkpoint",
				title: "Guardar Estado",
				checkpointType: "safe",
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "checkpoint"),
			createEdge("checkpoint", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain('step.do("guardar-estado"');
		expect(result.code).toContain("checkpoint:");
		expect(result.code).toContain("(safe)");
	});

	it("should generate Message step code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "message",
				type: "Message",
				title: "Send Notification",
				roles: ["client"],
				config: {
					channel: "email",
					templateName: "welcome",
					mergeVars: [{ key: "NOMBRE", value: "event.payload.name" }],
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "message"),
			createEdge("message", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain('step.do("send-notification"');
		expect(result.code).toContain("sendTemplateEmail");
		expect(result.code).toContain('templateName: "welcome"');
		// Message nodes must emit progress calls like API/Transform nodes
		expect(result.code).toContain("updateInstanceProgress");
		expect(result.code).toContain('status: "in_progress"');
	});

	it("should include metadata in comments when provided", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const metadata: WorkflowMetadata = {
			name: "Test Workflow",
			description: "A test workflow for unit testing",
			version: "1.0.0",
			author: "Test Author",
			tags: ["test"],
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
		};

		const result = generateWorkflowCode(nodes, edges, metadata);

		expect(result.code).toContain("Test Workflow");
		expect(result.code).toContain("A test workflow for unit testing");
		expect(result.code).toContain("Version: 1.0.0");
		expect(result.code).toContain("Author: Test Author");
	});

	it("should use custom class name from options", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const metadata: WorkflowMetadata = {
			name: "Credit Application",
			description: "",
			version: "1.0.0",
			author: "",
			tags: [],
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
		};

		const result = generateWorkflowCode(nodes, edges, metadata, {
			className: "CreditApplicationWorkflow",
		});

		expect(result.code).toContain("class CreditApplicationWorkflow");
	});

	it("should generate imports when includeImports is true", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const result = generateWorkflowCode(nodes, edges, undefined, {
			includeImports: true,
		});

		expect(result.code).toContain("WorkflowEntrypoint");
		expect(result.code).toContain("WorkflowEvent");
		expect(result.code).toContain("WorkflowStep");
		expect(result.code).toContain('from "cloudflare:workers"');
	});

	it("should not generate imports when includeImports is false", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const result = generateWorkflowCode(nodes, edges, undefined, {
			includeImports: false,
		});

		expect(result.code).not.toContain("import {");
	});

	it("should return error message when no Start node found", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("Error: No Start node found");
		expect(result.warnings).toContain("No Start node found in workflow");
	});

	it("should warn about unreachable nodes", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form1", type: "Form", title: "Form 1" }),
			createNode({
				id: "orphan",
				type: "Form",
				title: "Orphan Form",
			}), // Not connected
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form1"),
			createEdge("form1", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(
			result.warnings.some((w) => w.includes("not reachable from Start")),
		).toBe(true);
	});
});

describe("generateWorkflowCode with Join nodes", () => {
	it("should generate Join step code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "join", type: "Join", title: "Merge Point" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "join"),
			createEdge("join", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("Join: Merge Point");
		expect(result.code).toContain("merging");
	});
});

describe("generateWorkflowCode with FlagChange nodes", () => {
	it("should generate FlagChange step using service binding", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "flag",
				type: "FlagChange",
				title: "Update Status",
				config: {
					flagChanges: [
						{ flagId: "status", optionId: "approved" },
						{ flagId: "priority", optionId: "high" },
					],
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "flag"),
			createEdge("flag", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("Flag Change: Update Status");
		expect(result.code).toContain("WORKFLOW_SVC.batchUpdateFlagState");
		expect(result.code).toContain("workflowId: this.env.WORKFLOW_ID");
		expect(result.code).toContain('"status"');
		expect(result.code).toContain('"approved"');
		expect(result.code).toContain('"priority"');
		expect(result.code).toContain('"high"');
		expect(result.code).toContain("instanceId: event.instanceId");
		// Should NOT use old FLAGS or fetch patterns
		expect(result.code).not.toContain("this.env.FLAGS");
		expect(result.code).not.toContain("flags.set(");
		expect(result.code).not.toContain("WORKFLOW_SVC.fetch");
	});

	it("should handle FlagChange with no flag changes", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "flag",
				type: "FlagChange",
				title: "Empty Flag",
				config: {},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "flag"),
			createEdge("flag", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("Flag Change: Empty Flag");
		expect(result.code).toContain(
			"Configure flag changes in the workflow editor",
		);
	});

	it("should generate WorkflowEnv with WORKFLOW_SVC RPC type and WORKFLOW_ID bindings", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("WORKFLOW_SVC: {");
		expect(result.code).toContain("batchUpdateFlagState");
		expect(result.code).toContain("WORKFLOW_ID: string");
		// Should NOT contain old bindings or Fetcher type
		expect(result.code).not.toContain("WORKFLOW_SVC: Fetcher");
		expect(result.code).not.toContain("FLAGS?: unknown");
		expect(result.code).not.toContain("FORMS?: unknown");
	});

	it("should include user-defined variables in WorkflowEnv when userVariables are provided", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const userVariables = [
			{ name: "API_BASE_URL", isSecret: false },
			{ name: "API_SECRET_KEY", isSecret: true },
			{ name: "NLS_CLIENT_ID", isSecret: false },
		];

		const result = generateWorkflowCode(
			nodes,
			edges,
			undefined,
			{},
			userVariables,
		);

		expect(result.code).toContain("API_BASE_URL: string;");
		expect(result.code).toContain("API_SECRET_KEY: string;");
		expect(result.code).toContain("NLS_CLIENT_ID: string;");
	});

	it("should not add extra env bindings when userVariables is empty array", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const withEmpty = generateWorkflowCode(nodes, edges, undefined, {}, []);
		const withUndefined = generateWorkflowCode(nodes, edges);

		expect(withEmpty.code).toContain("interface WorkflowEnv");
		expect(withUndefined.code).toContain("interface WorkflowEnv");
	});

	it("should not add extra env bindings when userVariables is not provided", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).not.toContain("API_BASE_URL: string;");
		expect(result.code).not.toContain("API_SECRET_KEY: string;");
	});

	it("should produce stable checksum for FlagChange node (no formatting drift)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "flag",
				type: "FlagChange",
				title: "Update Status",
				config: {
					flagChanges: [
						{ flagId: "status-flag-id", optionId: "approved-option-id" },
					],
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "flag"),
			createEdge("flag", "end"),
		];

		// Generate twice — must produce identical code (no timestamps, no random ids)
		const result1 = generateWorkflowCode(nodes, edges, undefined, {
			includeComments: false,
		});
		const result2 = generateWorkflowCode(nodes, edges, undefined, {
			includeComments: false,
		});

		expect(result1.code).toBe(result2.code);
	});
});

describe("generateWorkflowCode with Challenge branching", () => {
	it("should generate Challenge branching code with both branches", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Approval",
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 24, unit: "hours" },
				},
			}),
			createNode({ id: "end-approved", type: "End", title: "Approved" }),
			createNode({ id: "end-rejected", type: "Reject", title: "Rejected" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end-approved", { fromPort: "top" }),
			createEdge("challenge", "end-rejected", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		// Challenge nodes get a hoisted let variable used in the if/else branch.
		// The raw event var uses the `_<alias>Evt` pattern; the output var uses the alias.
		expect(result.code).toContain("let _approvalEvt: unknown = null;");
		expect(result.code).toContain("_approvalEvt = await waitForEventDurable(");
		expect(result.code).not.toContain("const approval");
		expect(result.code).toContain("if (approval.accepted) {");
		expect(result.code).toContain("return { success: true");
		expect(result.code).toContain("} else {");
		expect(result.code).toContain("return { success: false");
	});

	it("should include node.roles in Challenge comment for change detection", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobacion",
				roles: ["credit_agent", "org_manager"],
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 5, unit: "minutes" },
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("roles: credit_agent, org_manager");
	});

	it("should include retry roles in Challenge comment when retries are configured", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobacion",
				roles: ["credit_agent"],
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 5, unit: "minutes" },
					retries: { maxRetries: 2, roles: ["org_manager"] },
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("roles: credit_agent");
		expect(result.code).toContain("retry-roles: org_manager");
	});

	it("should produce different checksums when Challenge roles change", () => {
		const baseConfig = {
			challengeType: "acceptance",
			challengeTimeout: { value: 5, unit: "minutes" },
		};

		const nodes1: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobacion",
				roles: ["credit_agent"],
				config: baseConfig,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const nodes2: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobacion",
				roles: ["credit_agent", "org_manager"],
				config: baseConfig,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end"),
		];

		const result1 = generateWorkflowCode(nodes1, edges);
		const result2 = generateWorkflowCode(nodes2, edges);

		expect(result1.code).not.toBe(result2.code);
	});

	it("should produce different code when Form formId or formVersion changes", () => {
		const sharedEdges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];

		const nodesWithoutForm: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos",
				roles: ["client"],
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const nodesWithFormId: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos",
				roles: ["client"],
				config: { formId: "abc-123" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const nodesWithFormIdV2: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos",
				roles: ["client"],
				config: { formId: "abc-123", formVersion: 2 },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const codeNoForm = generateWorkflowCode(nodesWithoutForm, sharedEdges).code;
		const codeFormId = generateWorkflowCode(nodesWithFormId, sharedEdges).code;
		const codeFormV2 = generateWorkflowCode(
			nodesWithFormIdV2,
			sharedEdges,
		).code;

		expect(codeNoForm).not.toBe(codeFormId);
		expect(codeFormId).not.toBe(codeFormV2);
	});
});

describe("generateWorkflowCode edge cases", () => {
	it("should warn about nodes with multiple outgoing edges that are not Decision or Challenge", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form", type: "Form", title: "Form" }),
			createNode({ id: "end1", type: "End", title: "End 1" }),
			createNode({ id: "end2", type: "End", title: "End 2" }),
		];

		// Form node has two outgoing edges (invalid but should be handled)
		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end1"),
			createEdge("form", "end2"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(
			result.warnings.some((w) => w.includes("multiple outgoing edges")),
		).toBe(true);
	});

	it("should handle nodes with missing titles", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "" }),
			createNode({ id: "end", type: "End", title: "" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const result = generateWorkflowCode(nodes, edges);

		// Should still generate valid code
		expect(result.code).toContain("class GeneratedWorkflow");
		expect(result.code).toContain("return { success: true");
	});

	it("should handle Transform node with no code", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Transform",
				config: {},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "transform"),
			createEdge("transform", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain('step.do("transform"');
		expect(result.code).toContain("// Transform logic");
	});

	it("should handle Checkpoint with normal type", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "checkpoint",
				type: "Checkpoint",
				title: "Save State",
				checkpointType: "normal",
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "checkpoint"),
			createEdge("checkpoint", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("Checkpoint: Save State");
		expect(result.code).not.toContain("(safe)");
	});

	it("should handle Message node (email) with template and merge vars", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "message",
				type: "Message",
				title: "Notify Email",
				roles: ["client"],
				config: {
					channel: "email",
					templateName: "my-template",
					subject: "Tu solicitud",
					mergeVars: [
						{ key: "NOMBRE", value: "event.payload.nombre" },
						{ key: "MONTO", value: "500" },
					],
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "message"),
			createEdge("message", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("sendTemplateEmail");
		expect(result.code).toContain('templateName: "my-template"');
		expect(result.code).toContain('subject: "Tu solicitud"');
		expect(result.code).toContain("NOMBRE: event.payload.nombre as string");
		expect(result.code).toContain('MONTO: "500"');
		expect(result.code).toContain("NOTIFICATIONS_SERVICE");
		// WorkflowEnv should include NOTIFICATIONS_SERVICE and CASES_SVC
		expect(result.code).toContain("NOTIFICATIONS_SERVICE: {");
		expect(result.code).toContain("CASES_SVC: {");
		expect(result.code).toContain("getCaseRoleContacts");
		// With roles configured, should use RPC refresh + fallback logic
		expect(result.code).toContain("CASES_SVC.getCaseRoleContacts");
		expect(result.code).toContain("roleContacts");
		// Errors must be fatal: no try-catch swallowing failures
		expect(result.code).not.toContain("non-fatal");
		expect(result.code).toContain('throw new Error("[Message]');
		// Progress tracking must be emitted for Message nodes
		expect(result.code).toContain("updateInstanceProgress");
	});

	it("should handle Message node (email) without template name", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "message",
				type: "Message",
				title: "Notify",
				config: { channel: "email", mergeVars: [] },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "message"),
			createEdge("message", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("sendTemplateEmail");
		expect(result.code).toContain("TODO: set Mandrill template name");
		expect(result.code).toContain("TODO: add template merge variables");
		// WorkflowEnv declares both methods; only sendTemplateEmail is called in the step
		expect(result.code).not.toContain("await notifications.sendSms");
	});

	it("should handle Message node (sms) with body", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "message",
				type: "Message",
				title: "Notify SMS",
				roles: ["client"],
				config: {
					channel: "sms",
					body: "Tu solicitud fue procesada",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "message"),
			createEdge("message", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("sendSms");
		expect(result.code).toContain('body: "Tu solicitud fue procesada"');
		expect(result.code).toContain("NOTIFICATIONS_SERVICE");
		// WorkflowEnv declares both methods; only sendSms is called in the step
		expect(result.code).not.toContain("await notifications.sendTemplateEmail");
		// WorkflowEnv should include CASES_SVC for multi-role SMS
		expect(result.code).toContain("CASES_SVC: {");
		expect(result.code).toContain("CASES_SVC.getCaseRoleContacts");
		// Errors must be fatal: no try-catch swallowing failures
		expect(result.code).not.toContain("non-fatal");
		expect(result.code).toContain('throw new Error("[Message]');
		// Progress tracking must be emitted for Message nodes
		expect(result.code).toContain("updateInstanceProgress");
	});

	it("should handle Message node (sms) without body", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "message",
				type: "Message",
				title: "Notify",
				config: { channel: "sms" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "message"),
			createEdge("message", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("sendSms");
		expect(result.code).toContain("TODO: set SMS body");
	});

	it("should generate multi-role email message with CASES_SVC RPC refresh and fallback", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "message",
				type: "Message",
				title: "Notify Multi",
				roles: ["client", "seller", "org_manager"],
				config: {
					channel: "email",
					templateName: "notify-all",
					subject: "Actualización",
					mergeVars: [],
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "message"),
			createEdge("message", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// Should use CASES_SVC RPC for fresh contacts
		expect(result.code).toContain("CASES_SVC.getCaseRoleContacts");
		expect(result.code).toContain("event.payload.caseId");
		// Should include all three roles as target list
		expect(result.code).toContain('"client"');
		expect(result.code).toContain('"seller"');
		expect(result.code).toContain('"org_manager"');
		// Should have fallback to payload.roleContacts
		expect(result.code).toContain("event.payload.roleContacts");
		// Should collect emails from role contacts
		expect(result.code).toContain("recipientEmails");
		expect(result.code).toContain("toList");
		// WorkflowEnv must have CASES_SVC binding
		expect(result.code).toContain("CASES_SVC: {");
		expect(result.code).toContain("getCaseRoleContacts");
		// sendTemplateEmail should use toList
		expect(result.code).toContain(
			"to: toList.length === 1 ? toList[0] : toList",
		);
	});

	it("should NOT include NOTIFICATIONS_SERVICE in WorkflowEnv when no Message nodes", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).not.toContain("NOTIFICATIONS_SERVICE");
		// CASES_SVC is always included (for updateCaseObject) regardless of node types
		expect(result.code).toContain("CASES_SVC");
		expect(result.code).toContain("updateCaseObject");
	});

	it("should handle Decision node without condition", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Check",
				config: {},
			}),
			createNode({ id: "end-yes", type: "End", title: "Yes" }),
			createNode({ id: "end-no", type: "Reject", title: "No" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "end-yes", { fromPort: "top" }),
			createEdge("decision", "end-no", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("if (/* condition */)");
	});

	it("should handle API node without failure handling", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "api",
				type: "API",
				title: "Simple API",
				config: {},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "api"),
			createEdge("api", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain('step.do("simple-api"');
		expect(result.code).not.toContain("retries:");
	});

	it("should handle Challenge node without timeout config", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Approve",
				config: { challengeType: "signature" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end", { fromPort: "top" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		// Signature challenges now use the signature_signed event (not the old "signature" waitForEvent type)
		expect(result.code).toContain("CASES_SVC.createSignatureRequest");
		expect(result.code).toContain('"signature_signed"');
		expect(result.code).toContain('"72 hours"'); // default timeout
	});

	it("should generate camelCase variable names for forms with special characters", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form1",
				type: "Form",
				title: "Formulario A",
				roles: ["seller"],
			}),
			createNode({
				id: "form2",
				type: "Form",
				title: "Formulario B",
				roles: ["seller"],
			}),
			createNode({
				id: "form3",
				type: "Form",
				title: "Formulario C",
				roles: ["seller"],
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form1"),
			createEdge("form1", "form2"),
			createEdge("form2", "form3"),
			createEdge("form3", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// Step names should use kebab-case (Form nodes use waitForEvent)
		expect(result.code).toContain("step.waitForEvent");
		expect(result.code).toContain('"formulario-a"');
		expect(result.code).toContain('"formulario-b"');
		expect(result.code).toContain('"formulario-c"');

		// Should not contain invalid JavaScript identifiers
		expect(result.code).not.toContain("const formulario-a");
		expect(result.code).not.toContain("const formulario-b");
		expect(result.code).not.toContain("const formulario-c");
	});
});

describe("generateWorkflowCodeWithProgress", () => {
	it("should generate code with progress phases", async () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form", type: "Form", title: "Formulario" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];

		const { generateWorkflowCodeWithProgress } =
			await import("./code-generator");
		const result = await generateWorkflowCodeWithProgress(nodes, edges);

		expect(result.valid).toBe(true);
		expect(result.code).toBeTruthy();
		expect(result.phases).toHaveLength(5);
		expect(result.phases[0].id).toBe("validate");
		expect(result.phases[1].id).toBe("slugs");
		expect(result.phases[2].id).toBe("analyze");
		expect(result.phases[3].id).toBe("transpile");
		expect(result.phases[4].id).toBe("complete");
		expect(result.totalDurationMs).toBeGreaterThan(0);
	});

	it("should report phase updates through callback", async () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const updates: Array<any> = [];
		const { generateWorkflowCodeWithProgress } =
			await import("./code-generator");

		await generateWorkflowCodeWithProgress(
			nodes,
			edges,
			undefined,
			{},
			(phases) => {
				updates.push([...phases]);
			},
		);

		expect(updates.length).toBeGreaterThan(0);
		const lastUpdate = updates[updates.length - 1];
		expect(lastUpdate[lastUpdate.length - 1].status).toBe("done");
	});

	it("should return errors for invalid workflow", async () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "form", type: "Form", title: "Formulario" }),
		];

		const edges: WorkflowEdge[] = [];

		const { generateWorkflowCodeWithProgress } =
			await import("./code-generator");
		const result = await generateWorkflowCodeWithProgress(nodes, edges);

		expect(result.valid).toBe(false);
		expect(result.errors.length).toBeGreaterThan(0);
		expect(result.code).toBe("");
		const validatePhase = result.phases.find((p) => p.id === "validate");
		expect(validatePhase?.status).toBe("error");
	});

	it("should include warning logs in transpile phase when workflow has warnings", async () => {
		// Form with multiple outgoing edges triggers a warning (not a Decision/Challenge)
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form", type: "Form", title: "Formulario" }),
			createNode({ id: "end1", type: "End", title: "Fin 1" }),
			createNode({ id: "end2", type: "End", title: "Fin 2" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end1"),
			createEdge("form", "end2"),
		];

		const { generateWorkflowCodeWithProgress } =
			await import("./code-generator");
		const result = await generateWorkflowCodeWithProgress(nodes, edges);

		expect(result.valid).toBe(true);
		expect(result.warnings.length).toBeGreaterThan(0);
		const transpilePhase = result.phases.find((p) => p.id === "transpile");
		expect(
			transpilePhase?.logs.some(
				(log) => log.includes("Advertencias") || log.includes("⚠️"),
			),
		).toBe(true);
	});

	it("should include detailed logs in phases", async () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Decidir",
				config: { condition: "true" },
			}),
			createNode({ id: "form", type: "Form", title: "Formulario" }),
			createNode({ id: "checkpoint", type: "Checkpoint", title: "Checkpoint" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "form", { fromPort: "top" }),
			createEdge("decision", "checkpoint", { fromPort: "bottom" }),
			createEdge("form", "end"),
			createEdge("checkpoint", "end"),
		];

		const { generateWorkflowCodeWithProgress } =
			await import("./code-generator");
		const result = await generateWorkflowCodeWithProgress(nodes, edges);

		expect(result.valid).toBe(true);

		const validatePhase = result.phases.find((p) => p.id === "validate");
		expect(validatePhase?.logs.length).toBeGreaterThan(0);
		expect(validatePhase?.logs.some((log) => log.includes("5 nodos"))).toBe(
			true,
		);

		const analyzePhase = result.phases.find((p) => p.id === "analyze");
		expect(
			analyzePhase?.logs.some((log) => log.includes("Decisiones: 1")),
		).toBe(true);
		expect(
			analyzePhase?.logs.some((log) => log.includes("Checkpoints: 1")),
		).toBe(true);

		const transpilePhase = result.phases.find((p) => p.id === "transpile");
		expect(
			transpilePhase?.logs.some((log) => log.includes("líneas de código")),
		).toBe(true);
	});

	it("should include duration for each phase", async () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const { generateWorkflowCodeWithProgress } =
			await import("./code-generator");
		const result = await generateWorkflowCodeWithProgress(nodes, edges);

		for (const phase of result.phases) {
			if (phase.status === "done") {
				expect(phase.durationMs).toBeGreaterThanOrEqual(0);
			}
		}
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// Convergence / post-dominator tests
// These validate the fix for the "visited-set" bug where nodes after a
// branching point were generated inside the first branch only.
// ─────────────────────────────────────────────────────────────────────────────

describe("generateWorkflowCode – branch convergence (post-dominator fix)", () => {
	// ── Challenge + Join + End ──────────────────────────────────────────────

	it("Challenge: nodes after convergence (Join) are generated outside if/else", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobacion",
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 24, unit: "hours" },
				},
			}),
			createNode({
				id: "msg-accepted",
				type: "Message",
				title: "Mensaje Aceptacion",
				config: { type: "email" },
			}),
			createNode({
				id: "msg-rejected",
				type: "Message",
				title: "Mensaje Rechazo",
				config: { type: "email" },
			}),
			createNode({ id: "join", type: "Join", title: "Union" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "msg-accepted", { fromPort: "top" }),
			createEdge("challenge", "msg-rejected", { fromPort: "bottom" }),
			createEdge("msg-accepted", "join"),
			createEdge("msg-rejected", "join"),
			createEdge("join", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.warnings).toHaveLength(0);

		// Both messages must appear
		expect(result.code).toContain('step.do("mensaje-aceptacion"');
		expect(result.code).toContain('step.do("mensaje-rechazo"');

		// Join and End must appear AFTER the if/else, not inside a branch
		// Challenge "Aprobacion" → alias "aprobacion"
		const ifIdx = result.code.indexOf("if (aprobacion.accepted) {");
		const joinIdx = result.code.indexOf('step.do("union"');
		const returnIdx = result.code.indexOf("return { success: true");

		expect(ifIdx).toBeGreaterThanOrEqual(0);
		expect(joinIdx).toBeGreaterThan(ifIdx);
		expect(returnIdx).toBeGreaterThan(joinIdx);

		// The Join step must NOT be indented inside the if/else (2 tabs = method body, not nested)
		const joinLine = result.code
			.split("\n")
			.find((l) => l.includes('step.do("union"'))!;
		expect(joinLine).toBeDefined();
		expect(joinLine.startsWith("\t\tawait")).toBe(true); // 2 tabs = method body, not nested
	});

	// ── Decision + Join + End ───────────────────────────────────────────────

	it("Decision: nodes after convergence (Join) are generated outside if/else", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Verificar",
				config: { condition: "amount > 1000" },
			}),
			createNode({
				id: "form-a",
				type: "Form",
				title: "Formulario A",
				roles: ["org_manager"],
			}),
			createNode({
				id: "form-b",
				type: "Form",
				title: "Formulario B",
				roles: ["org_manager"],
			}),
			createNode({ id: "join", type: "Join", title: "Union" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "form-a", { fromPort: "top" }),
			createEdge("decision", "form-b", { fromPort: "bottom" }),
			createEdge("form-a", "join"),
			createEdge("form-b", "join"),
			createEdge("join", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.warnings).toHaveLength(0);
		expect(result.code).toContain("step.waitForEvent");
		expect(result.code).toContain('"formulario-a"');
		expect(result.code).toContain('"formulario-b"');

		const ifIdx = result.code.indexOf("if (amount > 1000)");
		const joinIdx = result.code.indexOf('step.do("union"');
		const returnIdx = result.code.indexOf("return { success: true");

		expect(joinIdx).toBeGreaterThan(ifIdx);
		expect(returnIdx).toBeGreaterThan(joinIdx);
	});

	// ── Decision with shared End node (no explicit Join) ───────────────────

	it("Decision: shared End after both branches is generated once outside if/else", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Condicion",
				config: { condition: "approved" },
			}),
			createNode({
				id: "msg-yes",
				type: "Message",
				title: "Aprobado",
				config: { type: "email" },
			}),
			createNode({
				id: "msg-no",
				type: "Message",
				title: "Rechazado",
				config: { type: "email" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "msg-yes", { fromPort: "top" }),
			createEdge("decision", "msg-no", { fromPort: "bottom" }),
			createEdge("msg-yes", "end"),
			createEdge("msg-no", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.warnings).toHaveLength(0);
		expect(result.code).toContain('step.do("aprobado"');
		expect(result.code).toContain('step.do("rechazado"');

		// return must appear exactly once
		const returnCount = (result.code.match(/return \{ success: true/g) ?? [])
			.length;
		expect(returnCount).toBe(1);

		// return appears after both message steps
		const approvedIdx = result.code.indexOf('step.do("aprobado"');
		const rejectedIdx = result.code.indexOf('step.do("rechazado"');
		const returnIdx = result.code.indexOf("return { success: true");
		expect(returnIdx).toBeGreaterThan(Math.max(approvedIdx, rejectedIdx));
	});

	// ── Challenge with shared End (no Join, no explicit convergence node) ──

	it("Challenge: shared End node is generated once outside if/else", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Firma",
				config: {
					challengeType: "signature",
					challengeTimeout: { value: 24, unit: "hours" },
				},
			}),
			createNode({
				id: "msg-ok",
				type: "Message",
				title: "Firmado",
				config: { type: "email" },
			}),
			createNode({
				id: "msg-fail",
				type: "Message",
				title: "Fallido",
				config: { type: "email" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "msg-ok", { fromPort: "top" }),
			createEdge("challenge", "msg-fail", { fromPort: "bottom" }),
			createEdge("msg-ok", "end"),
			createEdge("msg-fail", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.warnings).toHaveLength(0);
		const returnCount = (result.code.match(/return \{ success: true/g) ?? [])
			.length;
		expect(returnCount).toBe(1);

		const ifIdx = result.code.indexOf(
			"if ((firma as { payload: { accepted: boolean } }).payload.accepted)",
		);
		const returnIdx = result.code.indexOf("return { success: true");
		expect(returnIdx).toBeGreaterThan(ifIdx);
	});

	// ── Branches with independent End nodes (no convergence) ───────────────

	it("Decision: independent End/Reject nodes per branch (no convergence) – each branch has its own return", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Evaluar",
				config: { condition: "score >= 700" },
			}),
			createNode({ id: "end-ok", type: "End", title: "Aprobado" }),
			createNode({ id: "end-reject", type: "Reject", title: "Rechazado" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "end-ok", { fromPort: "top" }),
			createEdge("decision", "end-reject", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.warnings).toHaveLength(0);
		// Each branch has its own terminal – two return statements
		expect(result.code).toContain("return { success: true");
		expect(result.code).toContain("return { success: false");
	});

	// ── Nested Decision converging to a common node ─────────────────────────

	it("Nested Decision: inner and outer branches converge correctly", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "outer",
				type: "Decision",
				title: "Outer",
				config: { condition: "outer_cond" },
			}),
			createNode({
				id: "inner",
				type: "Decision",
				title: "Inner",
				config: { condition: "inner_cond" },
			}),
			createNode({
				id: "msg-a",
				type: "Message",
				title: "Mensaje A",
				config: { type: "email" },
			}),
			createNode({
				id: "msg-b",
				type: "Message",
				title: "Mensaje B",
				config: { type: "email" },
			}),
			createNode({
				id: "msg-c",
				type: "Message",
				title: "Mensaje C",
				config: { type: "email" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "outer"),
			createEdge("outer", "inner", { fromPort: "top" }),
			createEdge("outer", "msg-c", { fromPort: "bottom" }),
			createEdge("inner", "msg-a", { fromPort: "top" }),
			createEdge("inner", "msg-b", { fromPort: "bottom" }),
			createEdge("msg-a", "end"),
			createEdge("msg-b", "end"),
			createEdge("msg-c", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.warnings).toHaveLength(0);
		expect(result.code).toContain('step.do("mensaje-a"');
		expect(result.code).toContain('step.do("mensaje-b"');
		expect(result.code).toContain('step.do("mensaje-c"');

		// return appears only once (shared End)
		const returnCount = (result.code.match(/return \{ success: true/g) ?? [])
			.length;
		expect(returnCount).toBe(1);

		// The outer if/else appears before the inner if/else
		expect(result.code.indexOf("if (outer_cond)")).toBeLessThan(
			result.code.indexOf("if (inner_cond)"),
		);
	});

	// ── Continuation after convergence: post-join steps are generated ──────

	it("Decision + Join + Message + End: message after Join is generated correctly", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Decision",
				config: { condition: "cond" },
			}),
			createNode({
				id: "form-a",
				type: "Form",
				title: "Formulario A",
				roles: [],
			}),
			createNode({
				id: "form-b",
				type: "Form",
				title: "Formulario B",
				roles: [],
			}),
			createNode({ id: "join", type: "Join", title: "Union" }),
			createNode({
				id: "msg-final",
				type: "Message",
				title: "Mensaje Final",
				config: { type: "email" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "form-a", { fromPort: "top" }),
			createEdge("decision", "form-b", { fromPort: "bottom" }),
			createEdge("form-a", "join"),
			createEdge("form-b", "join"),
			createEdge("join", "msg-final"),
			createEdge("msg-final", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.warnings).toHaveLength(0);

		const joinIdx = result.code.indexOf('step.do("union"');
		const msgIdx = result.code.indexOf('step.do("mensaje-final"');
		const returnIdx = result.code.indexOf("return { success: true");

		expect(joinIdx).toBeGreaterThanOrEqual(0);
		expect(msgIdx).toBeGreaterThan(joinIdx);
		expect(returnIdx).toBeGreaterThan(msgIdx);
	});

	// ── Deterministic edge order (issue: delete+recreate edge) ──────────────

	it("produces identical code when edges are re-ordered (simulating delete+recreate)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Decisión",
				config: { condition: "cond" },
			}),
			createNode({
				id: "msg-a",
				type: "Message",
				title: "Mensaje A",
				config: { type: "email" },
			}),
			createNode({
				id: "msg-b",
				type: "Message",
				title: "Mensaje B",
				config: { type: "email" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edgesOriginal: WorkflowEdge[] = [
			createEdge("start", "decision", { id: "e1" }),
			createEdge("decision", "msg-a", { id: "e2", fromPort: "top" }),
			createEdge("decision", "msg-b", { id: "e3", fromPort: "bottom" }),
			createEdge("msg-a", "end", { id: "e4" }),
			createEdge("msg-b", "end", { id: "e5" }),
		];

		const edgesReordered: WorkflowEdge[] = [
			createEdge("start", "decision", { id: "e1" }),
			createEdge("decision", "msg-b", { id: "e3", fromPort: "bottom" }),
			createEdge("msg-b", "end", { id: "new-e4" }),
			createEdge("decision", "msg-a", { id: "new-e2", fromPort: "top" }),
			createEdge("msg-a", "end", { id: "new-e5" }),
		];

		const resultOriginal = generateWorkflowCode(nodes, edgesOriginal);
		const resultReordered = generateWorkflowCode(nodes, edgesReordered);

		expect(resultOriginal.code).toBe(resultReordered.code);
	});

	it("produces identical code regardless of edge ID changes", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Formulario",
				roles: [],
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edgesV1: WorkflowEdge[] = [
			createEdge("start", "form", { id: "edge-1000" }),
			createEdge("form", "end", { id: "edge-2000" }),
		];

		const edgesV2: WorkflowEdge[] = [
			createEdge("start", "form", { id: "edge-9999999" }),
			createEdge("form", "end", { id: "edge-8888888" }),
		];

		const resultV1 = generateWorkflowCode(nodes, edgesV1);
		const resultV2 = generateWorkflowCode(nodes, edgesV2);

		expect(resultV1.code).toBe(resultV2.code);
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// API node: config.url fix tests
// ─────────────────────────────────────────────────────────────────────────────

describe("generateWorkflowCode – API node config.url fix", () => {
	const baseNodes = (apiConfig: Record<string, unknown>) => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "api",
			type: "API",
			title: "Call API",
			config: apiConfig,
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
	];
	const baseEdges = () => [
		createEdge("start", "api"),
		createEdge("api", "end"),
	];

	it("should use config.url when provided", () => {
		const result = generateWorkflowCode(
			baseNodes({ url: "https://api.example.com/v1/resource", method: "POST" }),
			baseEdges(),
		);
		expect(result.code).toContain(
			'fetch("https://api.example.com/v1/resource"',
		);
	});

	it("should fall back to config.endpoint for legacy nodes", () => {
		const result = generateWorkflowCode(
			baseNodes({
				endpoint: "https://legacy.example.com/endpoint",
				method: "GET",
			}),
			baseEdges(),
		);
		expect(result.code).toContain(
			'fetch("https://legacy.example.com/endpoint"',
		);
	});

	it("should prefer config.url over config.endpoint when both exist", () => {
		const result = generateWorkflowCode(
			baseNodes({
				url: "https://new.example.com/api",
				endpoint: "https://old.example.com/api",
				method: "POST",
			}),
			baseEdges(),
		);
		expect(result.code).toContain('fetch("https://new.example.com/api"');
		expect(result.code).not.toContain("https://old.example.com/api");
	});

	it("should fall back to /api/endpoint when neither url nor endpoint is set", () => {
		const result = generateWorkflowCode(baseNodes({}), baseEdges());
		expect(result.code).toContain('fetch("/api/endpoint"');
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// validateNodeCodeSyntax tests
// ─────────────────────────────────────────────────────────────────────────────

describe("validateNodeCodeSyntax", () => {
	it("should pass for nodes without Transform or Decision", async () => {
		const { validateNodeCodeSyntax } = await import("./code-generator");
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const result = await validateNodeCodeSyntax(nodes);
		expect(result.valid).toBe(true);
		expect(result.errors).toHaveLength(0);
	});

	it("should pass for valid Transform code", async () => {
		const { validateNodeCodeSyntax } = await import("./code-generator");
		const nodes = [
			createNode({
				id: "t",
				type: "Transform",
				title: "Transform",
				config: { code: "return { ok: true };" },
			}),
		];
		const result = await validateNodeCodeSyntax(nodes);
		expect(result.valid).toBe(true);
	});

	it("should fail for Transform node with JSON object code (the reported bug)", async () => {
		const { validateNodeCodeSyntax } = await import("./code-generator");
		const nodes = [
			createNode({
				id: "t",
				type: "Transform",
				title: "Transformación 1",
				config: { code: '"example":"example"' },
			}),
		];
		const result = await validateNodeCodeSyntax(nodes);
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.includes("Transformación 1"))).toBe(
			true,
		);
	});

	it("should fail for Decision node with invalid condition", async () => {
		const { validateNodeCodeSyntax } = await import("./code-generator");
		const nodes = [
			createNode({
				id: "d",
				type: "Decision",
				title: "Decisión",
				config: { condition: "amount >" },
			}),
		];
		const result = await validateNodeCodeSyntax(nodes);
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.includes("Decisión"))).toBe(true);
	});

	it("should report errors for multiple invalid nodes", async () => {
		const { validateNodeCodeSyntax } = await import("./code-generator");
		const nodes = [
			createNode({
				id: "t",
				type: "Transform",
				title: "BadTransform",
				config: { code: '{"bad": "json"}' },
			}),
			createNode({
				id: "d",
				type: "Decision",
				title: "BadDecision",
				config: { condition: "amount >" },
			}),
		];
		const result = await validateNodeCodeSyntax(nodes);
		expect(result.valid).toBe(false);
		expect(result.errors.length).toBeGreaterThanOrEqual(2);
	});

	it("should skip Transform nodes without code", async () => {
		const { validateNodeCodeSyntax } = await import("./code-generator");
		const nodes = [
			createNode({
				id: "t",
				type: "Transform",
				title: "EmptyTransform",
				config: {},
			}),
		];
		const result = await validateNodeCodeSyntax(nodes);
		expect(result.valid).toBe(true);
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// generateWorkflowCodeWithProgress – syntax validation integration
// ─────────────────────────────────────────────────────────────────────────────

describe("generateWorkflowCodeWithProgress – syntax validation", () => {
	it("should fail with syntax error when Transform code contains bare JSON", async () => {
		const { generateWorkflowCodeWithProgress } =
			await import("./code-generator");

		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "t",
				type: "Transform",
				title: "Transformación 1",
				config: { code: '"example":"example"' },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [createEdge("start", "t"), createEdge("t", "end")];

		const result = await generateWorkflowCodeWithProgress(nodes, edges);

		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.includes("Transformación 1"))).toBe(
			true,
		);
		const validatePhase = result.phases.find((p) => p.id === "validate");
		expect(validatePhase?.status).toBe("error");
	});

	it("should succeed when Transform code is valid TypeScript", async () => {
		const { generateWorkflowCodeWithProgress } =
			await import("./code-generator");

		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "t",
				type: "Transform",
				title: "Calcular",
				config: { code: "return { ok: true };" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [createEdge("start", "t"), createEdge("t", "end")];

		const result = await generateWorkflowCodeWithProgress(nodes, edges);

		expect(result.valid).toBe(true);
		expect(result.code).toContain('step.do("calcular"');
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// API node bugfix: GET without body, PATCH with body, default method
// ─────────────────────────────────────────────────────────────────────────────

describe("generateWorkflowCode – API node method/body fix", () => {
	const apiNodes = (config: Record<string, unknown>) => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({ id: "api", type: "API", title: "API Call", config }),
		createNode({ id: "end", type: "End", title: "Fin" }),
	];
	const apiEdges = () => [createEdge("start", "api"), createEdge("api", "end")];

	it("GET requests should NOT include body or Content-Type header", () => {
		const result = generateWorkflowCode(
			apiNodes({ url: "https://example.com/data", method: "GET" }),
			apiEdges(),
		);
		expect(result.code).toContain('method: "GET"');
		expect(result.code).not.toContain("body:");
		expect(result.code).not.toContain("Content-Type");
	});

	it("DELETE requests should NOT include body or Content-Type header", () => {
		const result = generateWorkflowCode(
			apiNodes({ url: "https://example.com/data", method: "DELETE" }),
			apiEdges(),
		);
		expect(result.code).toContain('method: "DELETE"');
		expect(result.code).not.toContain("body:");
		expect(result.code).not.toContain("Content-Type");
	});

	it("POST requests should include body and Content-Type header", () => {
		const result = generateWorkflowCode(
			apiNodes({ url: "https://example.com/data", method: "POST" }),
			apiEdges(),
		);
		expect(result.code).toContain('method: "POST"');
		expect(result.code).toContain("body: JSON.stringify(event.payload)");
		expect(result.code).toContain("Content-Type");
	});

	it("PUT requests should include body and Content-Type header", () => {
		const result = generateWorkflowCode(
			apiNodes({ url: "https://example.com/data", method: "PUT" }),
			apiEdges(),
		);
		expect(result.code).toContain('method: "PUT"');
		expect(result.code).toContain("body:");
	});

	it("PATCH requests should include body and Content-Type header", () => {
		const result = generateWorkflowCode(
			apiNodes({ url: "https://example.com/data", method: "PATCH" }),
			apiEdges(),
		);
		expect(result.code).toContain('method: "PATCH"');
		expect(result.code).toContain("body: JSON.stringify(event.payload)");
		expect(result.code).toContain("Content-Type");
	});

	it("default method should be GET (not POST)", () => {
		const result = generateWorkflowCode(
			apiNodes({ url: "https://example.com/data" }),
			apiEdges(),
		);
		expect(result.code).toContain('method: "GET"');
		expect(result.code).not.toContain("body:");
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// Node output variables: only Challenge gets hoisted let declarations;
// API, Form, Transform, Checkpoint use direct await (no captured variable)
// ─────────────────────────────────────────────────────────────────────────────

describe("generateWorkflowCode – let variable declarations for node output", () => {
	it("should NOT declare let variables for API/Form/Transform/Checkpoint nodes", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Formulario Inicial",
				roles: ["client"],
			}),
			createNode({
				id: "api",
				type: "API",
				title: "Pokemon API",
				config: { url: "https://pokeapi.co/api/v2/pokemon/1/" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "api"),
			createEdge("api", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// No hoisted let for API or Form — avoids unused-variable lint errors
		expect(result.code).not.toContain("let formularioInicial");
		expect(result.code).not.toContain("let pokemonApi");

		// Form uses waitForEvent; API uses step.do
		expect(result.code).toContain("step.waitForEvent");
		expect(result.code).toContain('"formulario-inicial"');
		expect(result.code).toContain('await step.do("pokemon-api"');
	});

	it("should NOT declare let for Transform nodes", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Procesar Datos",
				config: { code: "return { ok: true };" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "transform"),
			createEdge("transform", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).not.toContain("let procesarDatos");
		expect(result.code).toContain('await step.do("procesar-datos"');
	});

	it("should NOT declare let for Checkpoint nodes", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "cp",
				type: "Checkpoint",
				title: "Guardar Estado",
				checkpointType: "safe",
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp"),
			createEdge("cp", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).not.toContain("let guardarEstado");
		expect(result.code).toContain('await step.do("guardar-estado"');
	});

	it("should declare let ONLY for Challenge nodes (result used in if/else branch)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobacion Manual",
				config: { challengeType: "acceptance" },
			}),
			createNode({ id: "end-ok", type: "End", title: "Aprobado" }),
			createNode({ id: "end-ko", type: "Reject", title: "Rechazado" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end-ok", { fromPort: "top" }),
			createEdge("challenge", "end-ko", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		// "Aprobacion Manual" → alias "aprobacionManual"; rawVar = "_aprobacionManualEvt"
		expect(result.code).toContain("let _aprobacionManualEvt: unknown = null;");
		expect(result.code).toContain(
			"_aprobacionManualEvt = await waitForEventDurable(",
		);
		expect(result.code).not.toContain("const aprobacionManual");
	});

	it("should NOT declare let for fire-and-forget nodes (Message, FlagChange, Join)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "msg",
				type: "Message",
				title: "Notificar",
				config: { type: "email" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "msg"),
			createEdge("msg", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).not.toContain("let notificar:");
		expect(result.code).not.toMatch(/^\s*let\s/m);
	});

	it("should NOT generate any let declarations when no Challenge nodes exist", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).not.toMatch(/\blet\s+\w+:\s*unknown\s*=\s*null/);
	});

	it("should use fallback variable name when challenge title is empty", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "",
				config: { challengeType: "acceptance" },
			}),
			createNode({ id: "end-ok", type: "End", title: "Ok" }),
			createNode({ id: "end-ko", type: "Reject", title: "Ko" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end-ok", { fromPort: "top" }),
			createEdge("challenge", "end-ko", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		// empty title → falls back to node.type "Challenge" → alias "challenge"; rawVar = "_challengeEvt"
		expect(result.code).toContain("let _challengeEvt: unknown = null;");
		expect(result.code).toContain("_challengeEvt = await waitForEventDurable(");
	});

	it("should handle Spanish characters in challenge variable names", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobación Básica",
				config: { challengeType: "acceptance" },
			}),
			createNode({ id: "end-ok", type: "End", title: "Ok" }),
			createNode({ id: "end-ko", type: "Reject", title: "Ko" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end-ok", { fromPort: "top" }),
			createEdge("challenge", "end-ko", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		// "Aprobación Básica" → alias "aprobacionBasica"; rawVar = "_aprobacionBasicaEvt"
		expect(result.code).toContain("let _aprobacionBasicaEvt: unknown = null;");
		expect(result.code).toContain(
			"_aprobacionBasicaEvt = await waitForEventDurable(",
		);
	});

	it("let declarations should appear before // Workflow started", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Test Approval",
				config: { challengeType: "acceptance" },
			}),
			createNode({ id: "end-ok", type: "End", title: "Ok" }),
			createNode({ id: "end-ko", type: "Reject", title: "Ko" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end-ok", { fromPort: "top" }),
			createEdge("challenge", "end-ko", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		// "Test Approval" → alias "testApproval"; rawVar = "_testApprovalEvt"
		const letIdx = result.code.indexOf("let _testApprovalEvt: unknown = null;");
		const startedIdx = result.code.indexOf("// Workflow started");

		expect(letIdx).toBeGreaterThanOrEqual(0);
		expect(startedIdx).toBeGreaterThan(letIdx);
	});

	it("should produce deterministic code (same input = same output)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Datos",
				roles: ["org_manager"],
			}),
			createNode({
				id: "api",
				type: "API",
				title: "Enviar",
				config: { url: "https://example.com", method: "POST" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "api"),
			createEdge("api", "end"),
		];

		const result1 = generateWorkflowCode(nodes, edges, undefined, {
			includeComments: false,
		});
		const result2 = generateWorkflowCode(nodes, edges, undefined, {
			includeComments: false,
		});

		expect(result1.code).toBe(result2.code);
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// Variable interpolation in generated strings
// ─────────────────────────────────────────────────────────────────────────────

describe("generateWorkflowCode – variable interpolation in generated strings", () => {
	const makeNodes = (apiConfig: Record<string, unknown>) => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "node-1773102326632",
			type: "API",
			title: "List Pokemon",
			config: {
				url: "https://pokeapi.co/api/v2/pokemon",
				method: "GET",
				outputSchema: {
					properties: [{ name: "results", type: "array", required: true }],
				},
			},
		}),
		createNode({
			id: "node-details",
			type: "API",
			title: "Get Pokemon Details",
			config: apiConfig,
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
	];
	const makeEdges = () => [
		createEdge("start", "node-1773102326632"),
		createEdge("node-1773102326632", "node-details"),
		createEdge("node-details", "end"),
	];

	it("API URL with variable ref should use backtick template literal", () => {
		const result = generateWorkflowCode(
			makeNodes({
				url: "${node-1773102326632.results[0].url}",
				method: "GET",
			}),
			makeEdges(),
		);

		// Must use backtick template literal with alias-based variable name (legacy node-ID → alias)
		// "List Pokemon" → alias "listPokemon"
		expect(result.code).toContain("fetch(`${listPokemon.results[0].url}`");
		// Must NOT contain the original hyphenated literal string form
		expect(result.code).not.toContain('"${node-1773102326632.results[0].url}"');
	});

	it("API URL with mixed static prefix and variable ref uses backtick template literal", () => {
		const result = generateWorkflowCode(
			makeNodes({
				url: "https://api.example.com/${node-1773102326632.id}",
				method: "GET",
			}),
			makeEdges(),
		);

		// "List Pokemon" → alias "listPokemon"
		expect(result.code).toContain(
			"fetch(`https://api.example.com/${listPokemon.id}`",
		);
	});

	it("API URL without variable refs continues to use double quotes", () => {
		const result = generateWorkflowCode(
			makeNodes({ url: "https://pokeapi.co/api/v2/pokemon/1", method: "GET" }),
			makeEdges(),
		);

		expect(result.code).toContain(
			'fetch("https://pokeapi.co/api/v2/pokemon/1"',
		);
	});

	it("Message email node uses sendTemplateEmail with merge var expression referencing upstream node", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "node-abc",
				type: "API",
				title: "Fetch Data",
				config: {
					url: "https://api.example.com",
					method: "GET",
					outputSchema: {
						properties: [{ name: "name", type: "string", required: true }],
					},
				},
			}),
			createNode({
				id: "message",
				type: "Message",
				title: "Notify",
				roles: ["client"],
				config: {
					channel: "email",
					templateName: "welcome-template",
					mergeVars: [{ key: "NOMBRE", value: "node_abc.name" }],
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [
			createEdge("start", "node-abc"),
			createEdge("node-abc", "message"),
			createEdge("message", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain("sendTemplateEmail");
		expect(result.code).toContain('templateName: "welcome-template"');
		expect(result.code).toContain("NOMBRE: node_abc.name as string");
	});

	it("Transform code with variable ref should have node IDs dehyphenated", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "node-data",
				type: "API",
				title: "Fetch Data",
				config: {
					url: "https://api.example.com",
					method: "GET",
					outputSchema: {
						properties: [{ name: "items", type: "array", required: true }],
					},
				},
			}),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Process",
				config: {
					code: "const count = ${node-data.items}.length;\nreturn { count };",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [
			createEdge("start", "node-data"),
			createEdge("node-data", "transform"),
			createEdge("transform", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// expandVariableRefs strips ${} and dehyphenates, so ${node-data.items}
		// becomes the plain property access node_data.items in the code body
		expect(result.code).toContain("const count = node_data.items.length;");
		// Must NOT contain the original hyphenated template-literal form
		expect(result.code).not.toContain("${node-data.items}");
	});
});

// ---------------------------------------------------------------------------
// Progress tracking injection tests
// ---------------------------------------------------------------------------

describe("generateWorkflowCode – progress tracking", () => {
	const meta: WorkflowMetadata = {
		name: "Progress Test",
		description: "",
		version: "1.0.0",
		author: "",
		tags: [],
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
	};

	it("injects updateInstanceProgress before and after a Form node (waiting_event + completed)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({ id: "form1", type: "Form", title: "My Form" }),
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "form1"),
			createEdge("form1", "end"),
		];

		const { code } = generateWorkflowCode(nodes, edges, meta);

		// Should contain waiting_event call before waitForEvent
		expect(code).toContain('"waiting_event"');
		expect(code).toContain('"form-submission-my-form"');

		// Should contain completed call after waitForEvent
		expect(code).toContain('"completed"');

		// WORKFLOW_SVC.updateInstanceProgress should appear at least twice for the form node
		const matches = (code.match(/WORKFLOW_SVC\.updateInstanceProgress/g) ?? [])
			.length;
		expect(matches).toBeGreaterThanOrEqual(2);
	});

	it("injects updateInstanceProgress for API node (in_progress + completed)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({
				id: "api1",
				type: "API",
				title: "Call API",
				config: { url: "https://example.com/api", method: "GET" },
			}),
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "api1"),
			createEdge("api1", "end"),
		];

		const { code } = generateWorkflowCode(nodes, edges, meta);

		expect(code).toContain('"in_progress"');
		expect(code).toContain('"completed"');
		const matches = (code.match(/WORKFLOW_SVC\.updateInstanceProgress/g) ?? [])
			.length;
		expect(matches).toBeGreaterThanOrEqual(2);
	});

	it("emits nodeId and nodeType in progress calls", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({ id: "chk1", type: "Checkpoint", title: "Save Point" }),
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "chk1"),
			createEdge("chk1", "end"),
		];

		const { code } = generateWorkflowCode(nodes, edges, meta);

		expect(code).toContain('"chk1"'); // nodeId
		expect(code).toContain('"Checkpoint"'); // nodeType
	});

	it("adds updateInstanceProgress signature to WorkflowEnv interface", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const { code } = generateWorkflowCode(nodes, edges, meta);

		expect(code).toContain("updateInstanceProgress");
		expect(code).toContain('"waiting_event"'); // part of the status union in the interface
	});
});

// ---------------------------------------------------------------------------
// updateCaseObject integration
// ---------------------------------------------------------------------------

describe("generateWorkflowCode – updateCaseObject calls", () => {
	it("emits _init call for Start node with instanceId and startedAt", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];
		const { code } = generateWorkflowCode(nodes, edges);

		expect(code).toContain("updateCaseObject");
		expect(code).toContain('"_init"');
		expect(code).toContain("event.instanceId");
		expect(code).toContain("startedAt");
	});

	it("emits updateCaseObject with node variable for Form nodes", () => {
		const formNode = createNode({
			id: "node-111",
			type: "Form",
			title: "Test Form",
			config: {
				outputSchema: {
					properties: [{ name: "field1", type: "string", required: true }],
				},
			},
		});
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			formNode,
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "node-111"),
			createEdge("node-111", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);

		// "Test Form" → alias "testForm"
		expect(code).toContain("updateCaseObject");
		expect(code).toContain('"test-form"');
		expect(code).toContain("testForm");
	});

	it("emits updateCaseObject with _status/_type for Message nodes", () => {
		const msgNode = createNode({
			id: "node-msg",
			type: "Message",
			title: "Notify User",
			roles: ["client"],
			config: {
				channel: "email",
				subject: "Hello",
				templateName: "greeting",
				mergeVars: {},
			},
		});
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			msgNode,
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "node-msg"),
			createEdge("node-msg", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);

		expect(code).toContain("_status");
		expect(code).toContain("_type");
		expect(code).toContain('"Message"');
		expect(code).toContain('"notify-user"');
	});

	it("emits updateCaseObject for End node with _status and _type", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];
		const { code } = generateWorkflowCode(nodes, edges);

		expect(code).toContain('"End"');
		expect(code).toContain('"fin"');
	});

	it("always includes CASES_SVC.updateCaseObject in WorkflowEnv regardless of node types", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];
		const { code } = generateWorkflowCode(nodes, edges);

		expect(code).toContain("CASES_SVC");
		expect(code).toContain("updateCaseObject");
		expect(code).toContain("(caseId: string, data: Record<string, unknown>)");
	});
});

// =============================================================================
// Retry patterns
// =============================================================================

import { detectRetryZones } from "./code-generator";

describe("detectRetryZones", () => {
	it("returns empty array when no Reject nodes have allowRetry", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start" }),
			createNode({ id: "cp", type: "Checkpoint", title: "CP" }),
			createNode({
				id: "rej",
				type: "Reject",
				config: { allowRetry: false },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp"),
			createEdge("cp", "rej"),
		];
		expect(detectRetryZones(nodes, edges)).toHaveLength(0);
	});

	it("detects one zone for a Reject -> Checkpoint retry edge", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start" }),
			createNode({ id: "cp", type: "Checkpoint", title: "Test Checkpoint" }),
			createNode({
				id: "rej",
				type: "Reject",
				config: { allowRetry: true, maxRetries: 2 },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp"),
			createEdge("rej", "cp"), // retry back-edge
		];
		const zones = detectRetryZones(nodes, edges);
		expect(zones).toHaveLength(1);
		expect(zones[0].checkpointNodeId).toBe("cp");
		expect(zones[0].rejectNodeIds).toContain("rej");
		expect(zones[0].maxRetries).toBe(2);
		expect(zones[0].unlimited).toBe(false);
		expect(zones[0].retryVarName).toMatch(/^retry_/);
	});

	it("marks zone as unlimited when maxRetries=0 (editor default = unlimited)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start" }),
			createNode({ id: "cp", type: "Checkpoint", title: "CP" }),
			createNode({
				id: "rej",
				type: "Reject",
				config: { allowRetry: true, maxRetries: 0 },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp"),
			createEdge("rej", "cp"),
		];
		const zones = detectRetryZones(nodes, edges);
		expect(zones).toHaveLength(1);
		expect(zones[0].unlimited).toBe(true);
	});

	it("marks zone as unlimited when maxRetries is not set (undefined)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start" }),
			createNode({ id: "cp", type: "Checkpoint", title: "CP" }),
			createNode({
				id: "rej",
				type: "Reject",
				config: { allowRetry: true },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp"),
			createEdge("rej", "cp"),
		];
		const zones = detectRetryZones(nodes, edges);
		expect(zones).toHaveLength(1);
		expect(zones[0].unlimited).toBe(true);
	});

	it("detects two zones for two independent Reject -> Checkpoint edges", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start" }),
			createNode({ id: "cp1", type: "Checkpoint", title: "CP 1" }),
			createNode({ id: "cp2", type: "Checkpoint", title: "CP 2" }),
			createNode({
				id: "rej1",
				type: "Reject",
				config: { allowRetry: true, maxRetries: 1 },
			}),
			createNode({
				id: "rej2",
				type: "Reject",
				config: { allowRetry: true, maxRetries: 3 },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp1"),
			createEdge("rej1", "cp1"),
			createEdge("cp1", "cp2"),
			createEdge("rej2", "cp2"),
		];
		const zones = detectRetryZones(nodes, edges);
		expect(zones).toHaveLength(2);
	});
});

describe("Pattern 1 — Reject to Checkpoint retry loop", () => {
	// Build a minimal workflow:
	// Start -> Checkpoint -> Challenge --(accepted)--> End
	//                                 --(rejected)--> Rejected (allowRetry: 2, -> Checkpoint)
	const buildPattern1Nodes = (): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "cp",
			type: "Checkpoint",
			title: "Test Checkpoint",
		}),
		createNode({
			id: "challenge",
			type: "Challenge",
			title: "Mi Challenge",
			config: { challengeType: "acceptance" },
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
		createNode({
			id: "rej",
			type: "Reject",
			title: "Rechazado",
			config: { allowRetry: true, maxRetries: 2 },
		}),
	];

	const buildPattern1Edges = (): WorkflowEdge[] => [
		createEdge("start", "cp"),
		createEdge("cp", "challenge"),
		createEdge("challenge", "end", { fromPort: "top" }),
		createEdge("challenge", "rej", { fromPort: "bottom" }),
		createEdge("rej", "cp"), // retry back-edge
	];

	it("generates a labeled for loop around the retry zone", () => {
		const { code } = generateWorkflowCode(
			buildPattern1Nodes(),
			buildPattern1Edges(),
		);
		expect(code).toMatch(
			/retry_\w+:\s*for\s*\(let \w+ = 0; \w+ <= 2; \w+\+\+\)/,
		);
	});

	it("generates labeled continue inside the rejected branch", () => {
		const { code } = generateWorkflowCode(
			buildPattern1Nodes(),
			buildPattern1Edges(),
		);
		expect(code).toMatch(/continue retry_\w+;/);
	});

	it("generates return false when retries are exhausted", () => {
		const { code } = generateWorkflowCode(
			buildPattern1Nodes(),
			buildPattern1Edges(),
		);
		expect(code).toContain("return { success: false");
	});

	it("uses in_progress status for Reject while retrying (prevents premature terminal detection)", () => {
		const { code } = generateWorkflowCode(
			buildPattern1Nodes(),
			buildPattern1Edges(),
		);
		// Inside the retry branch (if rv < maxRetries), Reject must emit "in_progress"
		// so the cases-svc workflowProgress endpoint doesn't treat it as a final rejection.
		// Pattern in generated code: status: "in_progress" appears inside the if(rv < N) block.
		const rejectZoneStart = code.indexOf("// Workflow rejected (retry zone)");
		expect(rejectZoneStart).toBeGreaterThan(-1);
		const rejectZoneCode = code.slice(rejectZoneStart);
		// The progress call for retrying uses in_progress
		expect(rejectZoneCode).toMatch(/status:\s*"in_progress"/);
	});

	it("uses completed status for Reject only on final rejection", () => {
		const { code } = generateWorkflowCode(
			buildPattern1Nodes(),
			buildPattern1Edges(),
		);
		// After retries are exhausted (after the if/continue block), the progress call
		// uses "completed" so the endpoint correctly marks the case as rejected.
		const rejectZoneStart = code.indexOf("// Workflow rejected (retry zone)");
		const rejectZoneCode = code.slice(rejectZoneStart);
		// "in_progress" must appear first (inside the retry branch)
		const inProgressIdx = rejectZoneCode.search(/status:\s*"in_progress"/);
		// "completed" must appear after the retry branch
		const completedIdx = rejectZoneCode.search(/"_prog-[^"]*-completed"/);
		expect(inProgressIdx).toBeGreaterThan(-1);
		expect(completedIdx).toBeGreaterThan(-1);
		// The in_progress call must come before the completed call
		expect(inProgressIdx).toBeLessThan(completedIdx);
	});

	it("uses retry-suffixed step names inside the loop", () => {
		const { code } = generateWorkflowCode(
			buildPattern1Nodes(),
			buildPattern1Edges(),
		);
		// Step names must reference the retry variable when > 0
		expect(code).toMatch(/-r\$\{/);
	});

	it("does NOT generate a for loop when allowRetry is false", () => {
		const nodes = buildPattern1Nodes().map((n) =>
			n.id === "rej"
				? { ...n, config: { allowRetry: false, maxRetries: 0 } }
				: n,
		);
		// Remove retry back-edge
		const edges = buildPattern1Edges().filter(
			(e) => !(e.from === "rej" && e.to === "cp"),
		);
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).not.toMatch(/for\s*\(let \w+ = 0/);
	});

	it("generates an infinite for loop when maxRetries=0 (unlimited)", () => {
		const nodes = buildPattern1Nodes().map((n) =>
			n.id === "rej"
				? { ...n, config: { allowRetry: true, maxRetries: 0 } }
				: n,
		);
		const { code } = generateWorkflowCode(nodes, buildPattern1Edges());
		expect(code).toMatch(/\w+:\s*for\s*\(let \w+ = 0;\s*;\s*\w+\+\+\)/);
		// Should NOT have a numeric upper bound like `<= 0`
		expect(code).not.toMatch(/\w+ <= 0/);
	});

	it("generates always-continue (no return false) when unlimited", () => {
		const nodes = buildPattern1Nodes().map((n) =>
			n.id === "rej"
				? { ...n, config: { allowRetry: true, maxRetries: 0 } }
				: n,
		);
		const { code } = generateWorkflowCode(nodes, buildPattern1Edges());
		expect(code).toMatch(/continue retry_\w+;/);
		// With unlimited retries the Reject node should only emit continue, not return false
		expect(code).not.toContain("return { success: false");
		// Unlimited reject always uses "in_progress" (never reaches "completed" for the reject node)
		const unlimitedSection = code.slice(
			code.indexOf("// Workflow rejected — retrying (unlimited)"),
		);
		expect(unlimitedSection).toMatch(/status:\s*"in_progress"/);
	});

	it("no-regression: workflow without retry generates same code structure as before", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "form", type: "Form", title: "Formulario" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).not.toMatch(/for\s*\(let \w+ = 0/);
		expect(code).toContain("waitForEvent");
		expect(code).toContain("return { success: true");
	});
});

describe("Pattern 2 — Challenge inline retry loop", () => {
	const buildPattern2Nodes = (): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "challenge",
			type: "Challenge",
			title: "Mi Challenge",
			config: {
				challengeType: "acceptance",
				retries: { maxRetries: 3 },
			},
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
		createNode({ id: "rej", type: "Reject", title: "Rechazado", config: {} }),
	];

	const buildPattern2Edges = (): WorkflowEdge[] => [
		createEdge("start", "challenge"),
		createEdge("challenge", "end", { fromPort: "top" }),
		createEdge("challenge", "rej", { fromPort: "bottom" }),
	];

	it("generates an inline for loop around the waitForEvent", () => {
		const { code } = generateWorkflowCode(
			buildPattern2Nodes(),
			buildPattern2Edges(),
		);
		// Should have a loop for inline challenge retries
		expect(code).toMatch(/for\s*\(let \w+ = 0; \w+ <= 3; \w+\+\+\)/);
	});

	it("breaks out of the inline loop when accepted", () => {
		const { code } = generateWorkflowCode(
			buildPattern2Nodes(),
			buildPattern2Edges(),
		);
		expect(code).toContain("break;");
	});

	it("does NOT generate inline loop when no retries configured", () => {
		const nodes = buildPattern2Nodes().map((n) =>
			n.id === "challenge"
				? {
						...n,
						config: { challengeType: "acceptance" } as Record<string, unknown>,
					}
				: n,
		);
		const { code } = generateWorkflowCode(nodes, buildPattern2Edges());
		expect(code).not.toMatch(/for\s*\(let \w+ = 0/);
	});
});

describe("Pattern 3 — API return-to-checkpoint retry", () => {
	const buildPattern3Nodes = (): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "cp",
			type: "Checkpoint",
			title: "Mi Checkpoint",
		}),
		createNode({
			id: "api",
			type: "API",
			title: "External API",
			config: {
				url: "https://example.com/api",
				method: "POST",
				failureHandling: {
					onFailure: "return-to-checkpoint",
					maxRetries: 2,
					timeout: 30000,
				},
			},
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
		createNode({
			id: "rej",
			type: "Reject",
			title: "Rechazado",
			config: { allowRetry: true, maxRetries: 2 },
		}),
	];

	const buildPattern3Edges = (): WorkflowEdge[] => [
		createEdge("start", "cp"),
		createEdge("cp", "api"),
		createEdge("api", "end"),
		createEdge("rej", "cp"), // retry back-edge (needed for zone detection)
	];

	it("generates try/catch around the API step.do call", () => {
		const { code } = generateWorkflowCode(
			buildPattern3Nodes(),
			buildPattern3Edges(),
		);
		expect(code).toContain("try {");
		expect(code).toContain("} catch (_apiErr)");
	});

	it("generates continue inside catch to return to checkpoint", () => {
		const { code } = generateWorkflowCode(
			buildPattern3Nodes(),
			buildPattern3Edges(),
		);
		expect(code).toMatch(/continue retry_\w+;/);
	});

	it("rethrows after max retries are exhausted", () => {
		const { code } = generateWorkflowCode(
			buildPattern3Nodes(),
			buildPattern3Edges(),
		);
		expect(code).toContain("throw _apiErr;");
	});
});

describe("Pattern 4 — API/NLS continue-on-failure", () => {
	const buildContinueApiWorkflow = () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "api",
				type: "API",
				title: "External API",
				config: {
					url: "https://example.com/api",
					method: "GET",
					failureHandling: {
						onFailure: "continue",
						maxRetries: 0,
						timeout: 30000,
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "api"),
			createEdge("api", "end"),
		];
		return { nodes, edges };
	};

	it("wraps the API step.do call in try/catch that does NOT re-throw", () => {
		const { nodes, edges } = buildContinueApiWorkflow();
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain("try {");
		expect(code).toContain("} catch (_apiContErr)");
		// Unlike return-to-checkpoint / the generic error wrapper, this catch
		// must NOT propagate the error — the instance must keep running.
		expect(code).not.toContain("throw _apiContErr");
	});

	it("declares the output variable with `let ... | undefined` before the try", () => {
		const { nodes, edges } = buildContinueApiWorkflow();
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain(
			"let externalApi: Record<string, unknown> | undefined = undefined;",
		);
		const declIdx = code.indexOf(
			"let externalApi: Record<string, unknown> | undefined = undefined;",
		);
		// The inner try (continue-on-failure) must open right after the
		// declaration — search from declIdx to skip the OUTER try opened by
		// the generic wrapWithErrorHandler wrapper earlier in the same node.
		const tryIdx = code.indexOf("try {", declIdx);
		expect(declIdx).toBeGreaterThanOrEqual(0);
		expect(tryIdx).toBeGreaterThan(declIdx);
	});

	it("resets the output variable to undefined and records the error in the catch block", () => {
		const { nodes, edges } = buildContinueApiWorkflow();
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain("await this.env.WORKFLOW_SVC.recordInstanceError({");
		expect(code).toContain('nodeId: "api"');
		expect(code).toContain('nodeType: "API"');
		expect(code).toContain("externalApi = undefined;");
	});

	it("marks the case object with a failed status marker inside the catch block", () => {
		const { nodes, edges } = buildContinueApiWorkflow();
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain('_status: "failed"');
		expect(code).toContain("_error: _contMsg");
	});

	it("still marks progress as completed even though the strategy is continue", () => {
		const { nodes, edges } = buildContinueApiWorkflow();
		const { code } = generateWorkflowCode(nodes, edges);
		// The final progress-completed call must be OUTSIDE (after) the catch block,
		// so it always runs regardless of success/failure.
		const catchCloseIdx = code.lastIndexOf("} catch (_apiContErr)");
		const progCompletedIdx = code.indexOf('status: "completed"', catchCloseIdx);
		expect(progCompletedIdx).toBeGreaterThan(catchCloseIdx);
	});

	it("does NOT wrap in try/catch when onFailure is 'stop' (default/unhandled behavior)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "api",
				type: "API",
				title: "External API",
				config: {
					url: "https://example.com/api",
					method: "GET",
					failureHandling: {
						onFailure: "stop",
						maxRetries: 0,
						timeout: 30000,
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "api"),
			createEdge("api", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).not.toContain("_apiContErr");
	});

	it("wraps the NLS step.do call in try/catch that does NOT re-throw", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "nls-1",
				type: "NLS",
				title: "Cancel Loan",
				config: {
					functionId: "cancelLoan",
					fields: [{ fieldId: "loanNumber", value: "99", source: "manual" }],
					failureHandling: {
						onFailure: "continue",
						maxRetries: 0,
						timeout: 30000,
					},
				} as unknown as Record<string, unknown>,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "nls-1"),
			createEdge("nls-1", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain("nlsCancelLoan");
		expect(code).toContain("} catch (_nlsContErr)");
		expect(code).not.toContain("throw _nlsContErr");
		expect(code).toContain("cancelLoan = undefined;");
	});
});

// ---------------------------------------------------------------------------
// Snapshot test — exact user workflow (Form → Checkpoint → Challenge → Reject)
// ---------------------------------------------------------------------------
describe("Snapshot — user workflow: Form → Checkpoint → Challenge → Reject(retry=2)", () => {
	/**
	 * Mirrors the real workflow the user is testing:
	 * Start → Form → Checkpoint → Challenge → (top: End, bottom: Reject(retry=2) → Checkpoint)
	 */
	const buildUserWorkflowNodes = (): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "form",
			type: "Form",
			title: "Formulario",
			config: { outputSchema: [{ key: "data", label: "Data", type: "text" }] },
		}),
		createNode({ id: "cp", type: "Checkpoint", title: "test de checkpoint" }),
		createNode({
			id: "challenge",
			type: "Challenge",
			title: "Challenge",
			config: { challengeType: "acceptance" },
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
		createNode({
			id: "rej",
			type: "Reject",
			title: "Rechazado",
			config: { allowRetry: true, maxRetries: 2 },
		}),
	];

	const buildUserWorkflowEdges = (): WorkflowEdge[] => [
		createEdge("start", "form"),
		createEdge("form", "cp"),
		createEdge("cp", "challenge"),
		createEdge("challenge", "end", { fromPort: "top" }),
		createEdge("challenge", "rej", { fromPort: "bottom" }),
		createEdge("rej", "cp"), // retry back-edge
	];

	it("generates correct for loop structure (snapshot)", () => {
		const { code, warnings } = generateWorkflowCode(
			buildUserWorkflowNodes(),
			buildUserWorkflowEdges(),
		);

		// Print generated code for inspection
		// eslint-disable-next-line no-console
		console.log("\n=== GENERATED CODE SNAPSHOT ===\n", code);
		// eslint-disable-next-line no-console
		console.log("=== WARNINGS ===", warnings);

		// The for loop must wrap the Checkpoint → Challenge → Reject path
		// createVariableName converts "test de checkpoint" → "testDeCheckpoint"
		// so retryVarName = "retry_testDeCheckpoint"
		expect(code).toMatch(
			/retry_testDeCheckpoint:\s*for\s*\(let retry_testDeCheckpoint = 0; retry_testDeCheckpoint <= 2; retry_testDeCheckpoint\+\+\)/,
		);

		expect(code).toContain("continue retry_testDeCheckpoint;");

		// Must return success: false after retries exhausted
		expect(code).toContain("return { success: false");

		// Must return success: true on the accepted path
		expect(code).toContain("return { success: true");

		// Step names inside the loop must use the retry variable
		expect(code).toMatch(
			/retry_testDeCheckpoint > 0 \? `test-de-checkpoint-r\$\{retry_testDeCheckpoint\}`/,
		);

		// Reject uses in_progress while retrying (prevents premature terminal detection)
		expect(code).toContain(`status: "in_progress"`);
		// Only the FINAL rejection uses "completed" for the reject node
		const rejectZoneCode = code.slice(
			code.indexOf("// Workflow rejected (retry zone)"),
		);
		expect(rejectZoneCode).toContain(`status: "completed"`);

		// Progress calls are wrapped in step.do for durability
		expect(code).toContain(`await step.do("_prog-`);
		// Case object calls are wrapped in step.do for durability
		expect(code).toContain(`await step.do("_case-`);

		// No warnings expected
		expect(warnings).toHaveLength(0);
	});

	it("produces code where accepted path falls through to End", () => {
		const { code } = generateWorkflowCode(
			buildUserWorkflowNodes(),
			buildUserWorkflowEdges(),
		);

		// Accepted path (if block) should be empty or only contain the End code
		// The `return { success: true }` must come AFTER the for loop closes
		const forLoopStart = code.indexOf(
			"retry_testDeCheckpoint: for (let retry_testDeCheckpoint",
		);
		const returnTrue = code.indexOf("return { success: true");
		const closingBrace = code.lastIndexOf("}\n\n", returnTrue);
		// The return { success: true } should be OUTSIDE the for loop
		expect(returnTrue).toBeGreaterThan(forLoopStart);
		// There should be no `return { success: true }` inside the rejected branch
		const rejectBranchStart = code.indexOf("} else {");
		const rejectBranchEnd = code.indexOf("}\n\n", rejectBranchStart);
		const codeInRejectedBranch = code.slice(rejectBranchStart, rejectBranchEnd);
		expect(codeInRejectedBranch).not.toContain("return { success: true");
		expect(closingBrace).toBeGreaterThan(-1);
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// Fase 2 – API node auth / headers / body / response path
// ─────────────────────────────────────────────────────────────────────────────
function makeApiNode(config: Record<string, unknown> = {}) {
	return createNode({
		id: "api-1",
		type: "API",
		title: "Call API",
		config: { url: "https://api.example.com/data", method: "GET", ...config },
	});
}

function genApi(config: Record<string, unknown> = {}) {
	const node = makeApiNode(config);
	const startNode = createNode({
		id: "start-1",
		type: "Start",
		title: "Start",
		config: {},
	});
	const endNode = createNode({
		id: "end-1",
		type: "End",
		title: "End",
		config: {},
	});
	const nodes = [startNode, node, endNode];
	const edges = [
		{ id: "e1", from: "start-1", to: "api-1", label: null },
		{ id: "e2", from: "api-1", to: "end-1", label: null },
	];
	return generateWorkflowCode(nodes, edges);
}

describe("generateWorkflowCode – Fase 2 API auth: none", () => {
	it("generates plain fetch without Authorization when auth is none", () => {
		const result = genApi({ authConfig: { type: "none" } });
		expect(result.code).not.toContain("Authorization");
		expect(result.code).toContain("fetch(");
	});

	it("generates plain fetch without Authorization when authConfig is absent", () => {
		const result = genApi({});
		expect(result.code).not.toContain("Authorization");
	});
});

describe("generateWorkflowCode – Fase 2 API auth: bearer", () => {
	it("generates Bearer Authorization header using this.env ref", () => {
		const result = genApi({
			authConfig: { type: "bearer", bearerToken: "env:NLS_TOKEN" },
		});
		expect(result.code).toContain("this.env.NLS_TOKEN");
		expect(result.code).toContain("Bearer");
		expect(result.code).toContain('headers["Authorization"]');
	});

	it("generates Bearer Authorization header using literal value", () => {
		const result = genApi({
			authConfig: { type: "bearer", bearerToken: "my-literal-token" },
		});
		expect(result.code).toContain('"my-literal-token"');
		expect(result.code).not.toContain("this.env.my-literal-token");
		expect(result.code).toContain("Bearer");
	});

	it("auto-detects uppercase-only values as env var references (backward compat)", () => {
		const result = genApi({
			authConfig: { type: "bearer", bearerToken: "TOKEN_TEST" },
		});
		expect(result.code).toContain("this.env.TOKEN_TEST");
		expect(result.code).not.toContain('"TOKEN_TEST"');
	});

	it("maps a pure ${secret.NAME} picker token to this.env.NAME", () => {
		const result = genApi({
			authConfig: { type: "bearer", bearerToken: "${secret.NLS_TOKEN}" },
		});
		expect(result.code).toContain("this.env.NLS_TOKEN");
		// No template-literal wrapping around the secret when it's a pure token.
		expect(result.code).not.toContain("`${this.env.NLS_TOKEN}`");
		// And we never leak the literal picker syntax into the output.
		expect(result.code).not.toContain("secret.NLS_TOKEN");
	});
});

describe("generateWorkflowCode – Fase 2 API auth: api-key", () => {
	it("generates custom header using this.env ref for api-key auth", () => {
		const result = genApi({
			authConfig: {
				type: "api-key",
				apiKeyHeader: "X-Api-Key",
				apiKeyValue: "env:NLS_API_KEY",
			},
		});
		expect(result.code).toContain("this.env.NLS_API_KEY");
		expect(result.code).toContain('"X-Api-Key"');
	});

	it("generates custom header using literal value for api-key auth", () => {
		const result = genApi({
			authConfig: {
				type: "api-key",
				apiKeyHeader: "X-Api-Key",
				apiKeyValue: "literal-key-value",
			},
		});
		expect(result.code).toContain('"literal-key-value"');
		expect(result.code).not.toContain("this.env.literal-key-value");
	});
});

describe("generateWorkflowCode – Fase 2 API auth: oauth2", () => {
	it("generates a token step before the main API step", () => {
		const result = genApi({
			authConfig: {
				type: "oauth2-client-credentials",
				oauth2TokenUrl: "env:NLS_OAUTH_URL",
				oauth2ClientId: "env:NLS_CLIENT_ID",
				oauth2ClientSecret: "env:NLS_CLIENT_SECRET",
			},
		});
		expect(result.code).toContain("get-token-");
		expect(result.code).toContain("this.env.NLS_OAUTH_URL");
		expect(result.code).toContain("this.env.NLS_CLIENT_ID");
		expect(result.code).toContain("this.env.NLS_CLIENT_SECRET");
		expect(result.code).toContain("client_credentials");
		expect(result.code).toContain("access_token");
		// OAuth2 Bearer header in main step
		expect(result.code).toContain("Authorization");
	});

	it("generates password grant when username and password are set", () => {
		const result = genApi({
			authConfig: {
				type: "oauth2-client-credentials",
				oauth2TokenUrl: "env:NLS_URL",
				oauth2ClientId: "env:NLS_CLIENT_ID",
				oauth2ClientSecret: "env:NLS_CLIENT_SECRET",
				oauth2Username: "env:NLS_USERNAME",
				oauth2Password: "env:NLS_PASSWORD",
			},
		});
		expect(result.code).toContain("password");
		expect(result.code).toContain("this.env.NLS_USERNAME");
		expect(result.code).toContain("this.env.NLS_PASSWORD");
	});
});

describe("generateWorkflowCode – Fase 2 API custom headers", () => {
	it("generates custom headers in fetch call", () => {
		const result = genApi({
			customHeaders: [
				{ key: "X-Custom-Header", value: "literal-value" },
				{ key: "X-Tenant", value: "env:TENANT_ID" },
			],
		});
		expect(result.code).toContain('"X-Custom-Header"');
		expect(result.code).toContain('"literal-value"');
		expect(result.code).toContain('"X-Tenant"');
		expect(result.code).toContain("this.env.TENANT_ID");
	});

	it("ignores empty custom headers array", () => {
		const result = genApi({ customHeaders: [] });
		expect(result.code).not.toContain("X-Custom-Header");
	});

	it("supports ${secret.NAME} tokens in pure and mixed header values", () => {
		const result = genApi({
			customHeaders: [
				{ key: "X-Api-Key", value: "${secret.API_KEY}" },
				{ key: "X-Combined", value: "prefix-${secret.TENANT_ID}-suffix" },
			],
		});
		// Pure secret → bare this.env.X assignment (no backtick wrapper).
		expect(result.code).toContain('headers["X-Api-Key"] = this.env.API_KEY;');
		// Mixed literal + secret → template literal with this.env.X inside.
		expect(result.code).toContain(
			'headers["X-Combined"] = `prefix-${this.env.TENANT_ID}-suffix`;',
		);
		// Never leak the picker syntax.
		expect(result.code).not.toContain("secret.API_KEY");
		expect(result.code).not.toContain("secret.TENANT_ID");
	});
});

describe("generateWorkflowCode – Fase 2 API body: raw-json", () => {
	it("generates raw JSON body with interpolation", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "raw-json",
				rawJson: '{"loanId": "12345", "amount": 500}',
			},
		});
		expect(result.code).toContain('"loanId"');
		expect(result.code).toContain('"amount"');
		expect(result.code).toContain("body:");
	});

	it("expands ${secret.X} and ${node.prop} tokens inside raw JSON body", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "raw-json",
				rawJson:
					'{"apiKey": "${secret.STRIPE_KEY}", "customerId": "${node-123.id}"}',
			},
		});
		// Secret expanded to this.env.X
		expect(result.code).toContain("${this.env.STRIPE_KEY}");
		// Node ids dehyphenated
		expect(result.code).toContain("${node_123.id}");
		// Picker syntax is never leaked verbatim into the output.
		expect(result.code).not.toContain("secret.STRIPE_KEY");
	});
});

describe("generateWorkflowCode – ${secret.X} in Decision and Transform", () => {
	it("expands ${secret.X} inside Decision conditions", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Check flag",
				config: { condition: "${secret.FEATURE_FLAG} === 'on'" },
			}),
			createNode({ id: "end-top", type: "End", title: "Fin A" }),
			createNode({ id: "end-bot", type: "End", title: "Fin B" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "end-top", { fromPort: "top" }),
			createEdge("decision", "end-bot", { fromPort: "bottom" }),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("if (this.env.FEATURE_FLAG === 'on')");
		expect(result.code).not.toContain("${secret.FEATURE_FLAG}");
	});

	it("expands ${secret.X} inside Transform code bodies", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Build payload",
				config: {
					code: "return { apiKey: ${secret.STRIPE_KEY} };",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "transform"),
			createEdge("transform", "end"),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("apiKey: this.env.STRIPE_KEY");
		expect(result.code).not.toContain("${secret.STRIPE_KEY}");
	});

	it("does NOT use optional chaining for deep paths in Transform code (may be an assignment target)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "node-transform-src",
				type: "API",
				title: "Get Data",
				config: {
					url: "https://example.com",
					method: "GET",
					outputSchema: {
						properties: [{ name: "owner", type: "object" }],
					},
				},
			}),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Build payload",
				config: {
					code: "return { name: ${getData.owner.name} };",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "node-transform-src"),
			createEdge("node-transform-src", "transform"),
			createEdge("transform", "end"),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("name: getData.owner.name");
		expect(result.code).not.toContain("getData?.owner?.name");
	});
});

describe("generateWorkflowCode – start-node alias rewriting to event.payload", () => {
	it("rewrites ${inicio.clientAddress.zipCode} in Transform to event.payload.clientAddress.zipCode", () => {
		// Start title "Inicio" → alias "inicio". The picker stores
		// ${inicio.clientAddress.zipCode} but at runtime it must resolve to
		// event.payload.clientAddress.zipCode.
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Transform Address",
				config: {
					code: "return { zip: ${inicio.clientAddress.zipCode} };",
					outputSchema: {
						properties: [{ id: "p1", name: "zip", type: "string" }],
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "transform"),
			createEdge("transform", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain("event.payload.clientAddress.zipCode");
		expect(code).not.toContain("inicio.clientAddress");
	});

	it("rewrites ${start.clientAddress.zipCode} in Transform to event.payload.clientAddress.zipCode", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Transform Address",
				config: {
					code: "return { zip: ${start.clientAddress.zipCode} };",
					outputSchema: {
						properties: [{ id: "p1", name: "zip", type: "string" }],
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "transform"),
			createEdge("transform", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain("event.payload.clientAddress.zipCode");
		expect(code).not.toContain("start.clientAddress");
	});

	it("rewrites ${inicio.clientName} in Decision condition to event.payload.clientName", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Has name?",
				config: { condition: "${inicio.clientName} !== ''" },
			}),
			createNode({ id: "end-top", type: "End", title: "Si" }),
			createNode({ id: "end-bot", type: "End", title: "No" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "end-top", { fromPort: "top" }),
			createEdge("decision", "end-bot", { fromPort: "bottom" }),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain("event.payload?.clientName !== ''");
		expect(code).not.toContain("inicio.clientName");
	});

	it("does NOT rewrite other node aliases (form, API, etc.) to event.payload", () => {
		// The form node "Installation Address" gets alias "installationAddress".
		// It must NOT be rewritten to event.payload.
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form1",
				type: "Form",
				title: "Installation Address",
				roles: ["client"],
				config: {
					outputSchema: {
						properties: [{ id: "p1", name: "address", type: "object" }],
					},
				},
			}),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Use Form Output",
				config: {
					code: "return { zip: ${installationAddress.address.zip} };",
					outputSchema: {
						properties: [{ id: "p2", name: "zip", type: "string" }],
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "form1"),
			createEdge("form1", "transform"),
			createEdge("transform", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain("installationAddress.address.zip");
		expect(code).not.toContain("event.payload.address");
	});

	it("secret.X still resolves to this.env.X (not event.payload)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "transform",
				type: "Transform",
				title: "With secret",
				config: { code: "return { key: ${secret.MY_KEY} };" },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "transform"),
			createEdge("transform", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain("this.env.MY_KEY");
		expect(code).not.toContain("event.payload.MY_KEY");
	});
});

describe("generateWorkflowCode – Fase 2 API body: field-mapping", () => {
	it("generates body from field mappings", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "field-mapping",
				fieldMappings: [
					{ sourceExpression: "${node-123.customerId}", targetKey: "cifNo" },
					{ sourceExpression: "static-value", targetKey: "type" },
				],
			},
		});
		expect(result.code).toContain('"cifNo"');
		expect(result.code).toContain('"type"');
		expect(result.code).toContain("node_123.customerId");
		expect(result.code).toContain("body:");
	});
});

describe("generateWorkflowCode – Fase 2 API body: none (GET)", () => {
	it("does not add body or Content-Type when method is GET", () => {
		const result = genApi({
			method: "GET",
			bodyConfig: { mode: "none" },
		});
		expect(result.code).not.toContain("body:");
		expect(result.code).not.toContain("Content-Type");
	});
});

describe("Transform node inside retry zone", () => {
	// Start -> Checkpoint -> Transform -> Challenge --(accepted)--> End
	//                                               --(rejected)--> Reject (allowRetry: 2, -> Checkpoint)
	const buildNodes = (): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({ id: "cp", type: "Checkpoint", title: "Guardar" }),
		createNode({
			id: "transform",
			type: "Transform",
			title: "Calcular Total",
			config: { code: "return { total: 42 };" },
		}),
		createNode({
			id: "challenge",
			type: "Challenge",
			title: "Revision",
			config: { challengeType: "acceptance" },
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
		createNode({
			id: "rej",
			type: "Reject",
			title: "Rechazado",
			config: { allowRetry: true, maxRetries: 2 },
		}),
	];

	const buildEdges = (): WorkflowEdge[] => [
		createEdge("start", "cp"),
		createEdge("cp", "transform"),
		createEdge("transform", "challenge"),
		createEdge("challenge", "end", { fromPort: "top" }),
		createEdge("challenge", "rej", { fromPort: "bottom" }),
		createEdge("rej", "cp"),
	];

	it("uses retry-suffixed step names for Transform inside retry zone", () => {
		const { code } = generateWorkflowCode(buildNodes(), buildEdges());
		const transformStart = code.indexOf("// Transform: Calcular Total");
		expect(transformStart).toBeGreaterThan(-1);
		const transformCode = code.slice(transformStart, transformStart + 500);
		expect(transformCode).toMatch(/step\.do\(/);
		expect(transformCode).toMatch(/-r\$\{/);
	});

	it("passes retryVarName to progress calls for Transform", () => {
		const { code } = generateWorkflowCode(buildNodes(), buildEdges());
		const transformStart = code.indexOf("// Transform: Calcular Total");
		const nextNodeStart = code.indexOf("// Challenge:", transformStart);
		const transformSection = code.slice(transformStart, nextNodeStart);
		expect(transformSection).toMatch(/retryCount:/);
	});
});

describe("FlagChange node inside retry zone", () => {
	// Start -> Checkpoint -> FlagChange -> Challenge --(accepted)--> End
	//                                                --(rejected)--> Reject (allowRetry: 2, -> Checkpoint)
	const buildNodes = (): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({ id: "cp", type: "Checkpoint", title: "Guardar" }),
		createNode({
			id: "flag",
			type: "FlagChange",
			title: "Cambiar Estado",
			config: {
				flagChanges: [{ flagId: "status", optionId: "approved" }],
			},
		}),
		createNode({
			id: "challenge",
			type: "Challenge",
			title: "Revision",
			config: { challengeType: "acceptance" },
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
		createNode({
			id: "rej",
			type: "Reject",
			title: "Rechazado",
			config: { allowRetry: true, maxRetries: 2 },
		}),
	];

	const buildEdges = (): WorkflowEdge[] => [
		createEdge("start", "cp"),
		createEdge("cp", "flag"),
		createEdge("flag", "challenge"),
		createEdge("challenge", "end", { fromPort: "top" }),
		createEdge("challenge", "rej", { fromPort: "bottom" }),
		createEdge("rej", "cp"),
	];

	it("uses retry-suffixed step names for FlagChange inside retry zone", () => {
		const { code } = generateWorkflowCode(buildNodes(), buildEdges());
		const flagStart = code.indexOf("// Flag Change: Cambiar Estado");
		expect(flagStart).toBeGreaterThan(-1);
		const flagCode = code.slice(flagStart, flagStart + 500);
		expect(flagCode).toMatch(/step\.do\(/);
		expect(flagCode).toMatch(/-r\$\{/);
	});

	it("passes retryVarName to progress calls for FlagChange", () => {
		const { code } = generateWorkflowCode(buildNodes(), buildEdges());
		const flagStart = code.indexOf("// Flag Change: Cambiar Estado");
		const nextNodeStart = code.indexOf("// Challenge:", flagStart);
		const flagSection = code.slice(flagStart, nextNodeStart);
		expect(flagSection).toMatch(/retryCount:/);
	});

	it("passes retryVarName to case object calls for FlagChange", () => {
		const { code } = generateWorkflowCode(buildNodes(), buildEdges());
		const flagStart = code.indexOf("// Flag Change: Cambiar Estado");
		const nextNodeStart = code.indexOf("// Challenge:", flagStart);
		const flagSection = code.slice(flagStart, nextNodeStart);
		expect(flagSection).toMatch(/_case-flag.*-r\$\{/);
	});
});

describe("generateWorkflowCode – Fase 2 API response path", () => {
	it("extracts nested path from response", () => {
		const result = genApi({
			responseConfig: { extractPath: "payload.data" },
		});
		expect(result.code).toContain('"payload"');
		expect(result.code).toContain('"data"');
		expect(result.code).not.toContain("return (await response.json())");
	});

	it("returns full response when extractPath is empty", () => {
		const result = genApi({
			responseConfig: { extractPath: "" },
		});
		expect(result.code).toContain("return (await response.json())");
	});

	it("returns full response when responseConfig is absent", () => {
		const result = genApi({});
		expect(result.code).toContain("return (await response.json())");
	});
});

describe("generateWorkflowCode – Fase 2 API combined: auth + headers + body + response", () => {
	it("generates all features together correctly", () => {
		const result = genApi({
			method: "POST",
			authConfig: { type: "bearer", bearerToken: "env:NLS_TOKEN" },
			customHeaders: [{ key: "X-Client", value: "env:CLIENT_ID" }],
			bodyConfig: {
				mode: "field-mapping",
				fieldMappings: [{ sourceExpression: "${node-1.id}", targetKey: "id" }],
			},
			responseConfig: { extractPath: "result" },
		});
		expect(result.code).toContain("this.env.NLS_TOKEN");
		expect(result.code).toContain("Bearer");
		expect(result.code).toContain("this.env.CLIENT_ID");
		expect(result.code).toContain('"id"');
		expect(result.code).toContain('"result"');
	});
});

describe("generateWorkflowCode – Challenge exposed outputs (accepted/timedOut/respondedBy/respondedAt)", () => {
	const buildBasicNodes = (): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "challenge-abc",
			type: "Challenge",
			title: "Aprobación",
			config: {
				challengeType: "acceptance",
				challengeTimeout: { value: 30, unit: "minutes" },
			},
		}),
		createNode({ id: "end-ok", type: "End", title: "Ok" }),
		createNode({ id: "end-ko", type: "Reject", title: "Ko" }),
	];
	const buildBasicEdges = (): WorkflowEdge[] => [
		createEdge("start", "challenge-abc"),
		createEdge("challenge-abc", "end-ok", { fromPort: "top" }),
		createEdge("challenge-abc", "end-ko", { fromPort: "bottom" }),
	];

	it("hoists a typed output variable named after the node alias", () => {
		const { code } = generateWorkflowCode(buildBasicNodes(), buildBasicEdges());
		// alias for "Aprobación" → "aprobacion"; raw event var → "_aprobacionEvt"
		expect(code).toContain(
			"let aprobacion: { accepted: boolean; timedOut: boolean; respondedBy: string | null; respondedAt: string | null }",
		);
	});

	it("normalizes waitForEvent into { accepted, timedOut, respondedBy, respondedAt }", () => {
		const { code } = generateWorkflowCode(buildBasicNodes(), buildBasicEdges());
		expect(code).toContain("aprobacion = (_aprobacionEvt === null)");
		expect(code).toContain("timedOut: true");
		expect(code).toContain("timedOut: false");
		expect(code).toContain("respondedAt: new Date().toISOString()");
	});

	it("branches on the exposed output variable (outputVar.accepted)", () => {
		const { code } = generateWorkflowCode(buildBasicNodes(), buildBasicEdges());
		expect(code).toContain("if (aprobacion.accepted) {");
		expect(code).not.toContain(
			"if ((_aprobacionEvt as { payload: { accepted: boolean } }).payload.accepted)",
		);
	});

	it("downstream nodes can reference ${challenge-abc.accepted} via expanded path", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge-abc",
				type: "Challenge",
				title: "Aprobación",
				config: { challengeType: "acceptance" },
			}),
			createNode({
				id: "decision-1",
				type: "Decision",
				title: "Decide",
				config: {
					conditions: [
						{
							id: "c1",
							expression: "${challenge-abc.accepted}",
							target: "end-ok",
						},
					],
					defaultTarget: "end-ko",
				},
			}),
			createNode({ id: "end-ok", type: "End", title: "Ok" }),
			createNode({ id: "end-ko", type: "Reject", title: "Ko" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge-abc"),
			createEdge("challenge-abc", "decision-1", { fromPort: "top" }),
			createEdge("challenge-abc", "end-ko", { fromPort: "bottom" }),
			createEdge("decision-1", "end-ok"),
			createEdge("decision-1", "end-ko"),
		];

		const { code } = generateWorkflowCode(nodes, edges);
		// alias for "Aprobación" → "aprobacion"; downstream token ${challenge-abc.accepted} resolves to aprobacion.accepted
		expect(code).toContain("aprobacion.accepted");
	});

	it("uses outputVar.accepted in the inline retry break condition", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge-retry",
				type: "Challenge",
				title: "Reintento",
				config: {
					challengeType: "acceptance",
					retries: { maxRetries: 2, roles: [] },
				},
			}),
			createNode({ id: "end-ok", type: "End", title: "Ok" }),
			createNode({ id: "end-ko", type: "Reject", title: "Ko" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge-retry"),
			createEdge("challenge-retry", "end-ok", { fromPort: "top" }),
			createEdge("challenge-retry", "end-ko", { fromPort: "bottom" }),
		];

		const { code } = generateWorkflowCode(nodes, edges);
		// alias for "Reintento" → "reintento"; break condition uses the output alias
		expect(code).toContain("if (reintento.accepted) break;");
	});
});

// ---------------------------------------------------------------------------
// Message node: template string interpolation
// ---------------------------------------------------------------------------

describe("Message node: template string interpolation in subject and mergeVars", () => {
	const makeMessageNode = (config: Record<string, unknown>): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "msg",
			type: "Message",
			title: "Email",
			config: { channel: "email", templateName: "tpl", ...config },
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
	];
	const makeEdges = (): WorkflowEdge[] => [
		createEdge("start", "msg"),
		createEdge("msg", "end"),
	];

	it("emits literal string subject when no variables", () => {
		const nodes = makeMessageNode({ subject: "Bienvenido" });
		const { code } = generateWorkflowCode(nodes, makeEdges());
		expect(code).toContain('subject: "Bienvenido"');
	});

	it("emits JS template literal when subject has ${...} variable", () => {
		const nodes = makeMessageNode({
			subject: "Hola ${event.payload.clientName}",
		});
		const { code } = generateWorkflowCode(nodes, makeEdges());
		expect(code).toContain("subject: `Hola ${event.payload.clientName}`");
	});

	it("emits literal string for plain mergeVar value", () => {
		const nodes = makeMessageNode({
			mergeVars: [{ key: "VAL", value: "foo" }],
		});
		const { code } = generateWorkflowCode(nodes, makeEdges());
		expect(code).toContain('VAL: "foo"');
	});

	it("emits raw expression with as string for dot-path mergeVar value", () => {
		const nodes = makeMessageNode({
			mergeVars: [{ key: "NOMBRE", value: "event.payload.clientName" }],
		});
		const { code } = generateWorkflowCode(nodes, makeEdges());
		expect(code).toContain("NOMBRE: event.payload.clientName as string");
	});

	it("emits JS template literal for mergeVar value with ${...} interpolation", () => {
		const nodes = makeMessageNode({
			mergeVars: [
				{ key: "MSG", value: "Estimado ${event.payload.clientFirstName}" },
			],
		});
		const { code } = generateWorkflowCode(nodes, makeEdges());
		expect(code).toContain("MSG: `Estimado ${event.payload.clientFirstName}`");
	});

	it("emits JS template literal for mixed text+variable mergeVar value", () => {
		const nodes = makeMessageNode({
			mergeVars: [
				{
					key: "BODY",
					value:
						"Su caso ${event.payload.caseNumber} fue aprobado en ${event.payload.jurisdictionName}",
				},
			],
		});
		const { code } = generateWorkflowCode(nodes, makeEdges());
		expect(code).toContain(
			"BODY: `Su caso ${event.payload.caseNumber} fue aprobado en ${event.payload.jurisdictionName}`",
		);
	});

	it("rewrites ${inicio.clientName} in subject to event.payload.clientName", () => {
		// Start node title is "Inicio" → alias "inicio". The picker inserts
		// ${inicio.clientName} but the generated code must use event.payload.
		const nodes = makeMessageNode({
			subject: "Hola ${inicio.clientName}",
		});
		const { code } = generateWorkflowCode(nodes, makeEdges());
		expect(code).toContain("subject: `Hola ${event.payload.clientName}`");
		expect(code).not.toContain("inicio.clientName");
	});

	it("rewrites ${start.clientName} in subject to event.payload.clientName", () => {
		// Start node title is "Start" → alias "start".
		const nodesWithStart: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({
				id: "msg",
				type: "Message",
				title: "Email",
				config: {
					channel: "email",
					templateName: "tpl",
					subject: "Hola ${start.clientName}",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const { code } = generateWorkflowCode(nodesWithStart, makeEdges());
		expect(code).toContain("subject: `Hola ${event.payload.clientName}`");
		expect(code).not.toContain("start.clientName");
	});

	it("rewrites ${inicio.X} in mergeVar value to event.payload.X", () => {
		const nodes = makeMessageNode({
			mergeVars: [{ key: "NOMBRE", value: "${inicio.clientFirstName}" }],
		});
		const { code } = generateWorkflowCode(nodes, makeEdges());
		expect(code).toContain("NOMBRE: `${event.payload.clientFirstName}`");
		expect(code).not.toContain("inicio.");
	});

	it("does NOT rewrite non-start aliases (form/API node aliases) to event.payload", () => {
		// formNode alias should remain as-is (e.g. "installationAddress"), not
		// be rewritten to event.payload.
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form1",
				type: "Form",
				title: "Installation Address",
				roles: ["client"],
				config: {
					outputSchema: {
						properties: [{ id: "p1", name: "address", type: "object" }],
					},
				},
			}),
			createNode({
				id: "msg",
				type: "Message",
				title: "Email",
				config: {
					channel: "email",
					templateName: "tpl",
					subject: "Street: ${installationAddress.address.street}",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "form1"),
			createEdge("form1", "msg"),
			createEdge("msg", "end"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		expect(code).toContain(
			"subject: `Street: ${installationAddress.address.street}`",
		);
		expect(code).not.toContain("event.payload.address");
	});
});

// ---------------------------------------------------------------------------
// Cross-node variable hoisting: Form / API / Transform / GeneratePDF / etc.
// referenced from another node's own try/catch scope (linear flow, same
// branch, or post-merge).
// ---------------------------------------------------------------------------

describe("generateWorkflowCode – cross-node variable hoisting", () => {
	it("hoists a Form node that is in a Decision branch and referenced by a post-merge Transform", () => {
		// Graph: Start → Decision → (top: Form "alternateAddress") / (bottom: ∅) → Join → Transform that uses ${alternateAddress.address.street}
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Is Same Address",
				config: { condition: "${start.accepted}" },
			}),
			createNode({
				id: "altForm",
				type: "Form",
				title: "Alternate Address",
				roles: ["client"],
				config: {
					outputSchema: {
						properties: [{ id: "p1", name: "street", type: "string" }],
					},
				},
			}),
			createNode({ id: "join", type: "Join", title: "Join Address" }),
			createNode({
				id: "transform",
				type: "Transform",
				title: "Transform Address",
				config: {
					code: "return { street: ${alternateAddress.street} };",
					outputSchema: {
						properties: [{ id: "p2", name: "result", type: "string" }],
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "altForm", { fromPort: "bottom" }),
			createEdge("decision", "join", { fromPort: "top" }),
			createEdge("altForm", "join"),
			createEdge("join", "transform"),
			createEdge("transform", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// The Form node should be hoisted with let at the top of run()
		expect(result.code).toContain(
			"let alternateAddress: Record<string, unknown> | undefined = undefined;",
		);

		// Inside the branch, the assignment should NOT use const
		expect(result.code).toContain(
			"alternateAddress = (await waitForEventDurable(",
		);
		expect(result.code).not.toMatch(
			/const alternateAddress\s*=\s*\(await waitForEventDurable/,
		);

		// The Transform is generated post-merge (after the if/else block).
		// Search for "if (" starting from the hoisted `let` declaration to
		// avoid matching unrelated "if (" occurrences inside the hoisted
		// waitForEventDurable() helper function defined earlier in the file.
		const hoistIdx = result.code.indexOf(
			"let alternateAddress: Record<string, unknown> | undefined",
		);
		const ifIdx = result.code.indexOf("if (", hoistIdx);
		const transformIdx = result.code.indexOf('step.do("transform-address"');
		expect(hoistIdx).toBeLessThan(ifIdx);
		expect(transformIdx).toBeGreaterThan(ifIdx);

		expect(result.warnings).toHaveLength(0);
	});

	it("hoists a Form node even when referenced only within the same branch (each node has its own try/catch scope)", () => {
		// Graph: Start → Decision → (top: Form → Transform using ${form.field}) / (bottom: End) → End
		//
		// wrapWithErrorHandler wraps EVERY node (Form, Transform, ...) in its
		// own try/catch, so `const myForm = ...` declared while generating the
		// Form is scoped to the Form's own try block — even though the
		// Transform sits in the very same Decision branch, right after it, it
		// is a SEPARATE try block and cannot see `myForm` unless hoisted.
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Decide",
				config: { condition: "true" },
			}),
			createNode({
				id: "myForm",
				type: "Form",
				title: "My Form",
				roles: [],
				config: {
					outputSchema: {
						properties: [{ id: "p1", name: "value", type: "string" }],
					},
				},
			}),
			createNode({
				id: "innerTransform",
				type: "Transform",
				title: "Inner Transform",
				config: {
					code: "return { v: ${myForm.value} };",
				},
			}),
			createNode({ id: "endOk", type: "End", title: "OK" }),
			createNode({ id: "endKo", type: "Reject", title: "KO" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "myForm", { fromPort: "top" }),
			createEdge("myForm", "innerTransform"),
			createEdge("innerTransform", "endOk"),
			createEdge("decision", "endKo", { fromPort: "bottom" }),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain(
			"let myForm: Record<string, unknown> | undefined = undefined;",
		);
		expect(result.code).toContain("myForm = (await waitForEventDurable(");
		expect(result.code).not.toMatch(
			/const myForm\s*=\s*\(await waitForEventDurable/,
		);
	});

	it("hoists an API node that is in a Decision branch and referenced post-merge", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "dec",
				type: "Decision",
				title: "Check",
				config: { condition: "true" },
			}),
			createNode({
				id: "apiNode",
				type: "API",
				title: "Fetch Data",
				config: { url: "https://api.example.com/data", method: "GET" },
			}),
			createNode({ id: "joinNode", type: "Join", title: "Merge" }),
			createNode({
				id: "txNode",
				type: "Transform",
				title: "Use Data",
				config: {
					code: "return ${fetchData.result};",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "dec"),
			createEdge("dec", "apiNode", { fromPort: "top" }),
			createEdge("dec", "joinNode", { fromPort: "bottom" }),
			createEdge("apiNode", "joinNode"),
			createEdge("joinNode", "txNode"),
			createEdge("txNode", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain(
			"let fetchData: Record<string, unknown> | undefined = undefined;",
		);
		expect(result.code).toContain("fetchData = await step.do");
		expect(result.code).not.toMatch(/const fetchData\s*=\s*await step\.do/);
	});

	it("hoists a linear Form node referenced by a later Transform, but leaves an unreferenced API node as const (regression guard)", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form",
				type: "Form",
				title: "Linear Form",
				roles: [],
				config: {
					outputSchema: {
						properties: [{ id: "p1", name: "value", type: "string" }],
					},
				},
			}),
			createNode({
				id: "api",
				type: "API",
				title: "Linear Api",
				config: { url: "https://example.com", method: "GET" },
			}),
			createNode({
				id: "tx",
				type: "Transform",
				title: "Linear Transform",
				config: {
					code: "return ${linearForm.value};",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "form"),
			createEdge("form", "api"),
			createEdge("api", "tx"),
			createEdge("tx", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		// linearForm IS referenced (by the Transform, in a later, separate
		// try/catch block) → must be hoisted, or the Transform's `step.do`
		// callback would throw "ReferenceError: linearForm is not defined".
		expect(result.code).toContain(
			"let linearForm: Record<string, unknown> | undefined = undefined;",
		);
		expect(result.code).toContain("linearForm = (await waitForEventDurable(");
		expect(result.code).not.toMatch(
			/const linearForm\s*=\s*\(await waitForEventDurable/,
		);

		// linearApi is never referenced by any other node → no need to hoist.
		expect(result.code).not.toContain(
			"let linearApi: Record<string, unknown> | undefined",
		);
		expect(result.code).toContain("const linearApi = await step.do");
	});

	it("hoists a linear Form node referenced by a later GeneratePDF node's fieldMappings (regression: original bug report)", () => {
		// Graph: Start → Form ("Test Form") → GeneratePDF using ${testForm.name.firstName}
		// This mirrors the real-world workflow that surfaced the bug: the
		// GeneratePDF node's own try/catch block cannot see `testForm`,
		// declared inside the Form node's separate try/catch block, unless it
		// is hoisted to a `let` at the top of `run()`.
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "node-form",
				type: "Form",
				title: "Test Form",
				roles: ["client"],
				config: {
					outputSchema: {
						properties: [
							{
								id: "f1",
								name: "name",
								type: "object",
								properties: [
									{ id: "f1_firstName", name: "firstName", type: "string" },
								],
							},
							{ id: "f2", name: "phone", type: "string" },
						],
					},
				},
			}),
			createNode({
				id: "node-pdf",
				type: "GeneratePDF",
				title: "Generate UCC",
				config: {
					pdfTemplateId: "tpl-1",
					fieldMappings: [
						{ fieldName: "1bS", value: "${testForm.name.firstName}" },
						{ fieldName: "1bSfx", value: "${testForm.phone}" },
					],
				} satisfies Partial<GeneratePdfNodeConfig>,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "node-form"),
			createEdge("node-form", "node-pdf"),
			createEdge("node-pdf", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain(
			"let testForm: Record<string, unknown> | undefined = undefined;",
		);
		expect(result.code).toContain("testForm = (await waitForEventDurable(");
		expect(result.code).not.toMatch(
			/const testForm\s*=\s*\(await waitForEventDurable/,
		);
		// The hoisted let must be declared before the Form's own try block
		// (so it is in scope when GeneratePDF's separate try block reads it).
		const hoistIdx = result.code.indexOf(
			"let testForm: Record<string, unknown> | undefined",
		);
		const formTryIdx = result.code.indexOf("// Form: Test Form");
		const pdfFieldIdx = result.code.indexOf(
			'_pdfFieldValues["1bS"] = `${(testForm?.name?.firstName) ?? ""}`;',
		);
		expect(hoistIdx).toBeGreaterThanOrEqual(0);
		expect(hoistIdx).toBeLessThan(formTryIdx);
		expect(pdfFieldIdx).toBeGreaterThan(formTryIdx);
		expect(result.warnings).toHaveLength(0);
	});

	it("hoists a Form node in a Decision branch and referenced post-merge by a GeneratePDF node's fieldMappings", () => {
		// Graph: Start → Decision → (top: Form "altForm") / (bottom: ∅) → Join → GeneratePDF using ${altForm.value}
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Need Extra Info",
				config: { condition: "${start.accepted}" },
			}),
			createNode({
				id: "altForm",
				type: "Form",
				title: "Alt Form",
				roles: ["client"],
				config: {
					outputSchema: {
						properties: [{ id: "p1", name: "value", type: "string" }],
					},
				},
			}),
			createNode({ id: "join", type: "Join", title: "Join Info" }),
			createNode({
				id: "pdf",
				type: "GeneratePDF",
				title: "Generate Doc",
				config: {
					pdfTemplateId: "tpl-2",
					fieldMappings: [{ fieldName: "F1", value: "${altForm.value}" }],
				} satisfies Partial<GeneratePdfNodeConfig>,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];

		const edges: WorkflowEdge[] = [
			createEdge("start", "decision"),
			createEdge("decision", "altForm", { fromPort: "bottom" }),
			createEdge("decision", "join", { fromPort: "top" }),
			createEdge("altForm", "join"),
			createEdge("join", "pdf"),
			createEdge("pdf", "end"),
		];

		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain(
			"let altForm: Record<string, unknown> | undefined = undefined;",
		);
		expect(result.code).toContain("altForm = (await waitForEventDurable(");
		expect(result.code).not.toMatch(
			/const altForm\s*=\s*\(await waitForEventDurable/,
		);
		expect(result.code).toContain(
			'_pdfFieldValues["F1"] = `${(altForm?.value) ?? ""}`;',
		);
		expect(result.warnings).toHaveLength(0);
	});
});

// ─── Signature Challenge code generation ──────────────────────────────────────

describe("generateWorkflowCode — Signature Challenge", () => {
	const makeSignatureWorkflow = (sigConfig: Record<string, unknown>) => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "sig-challenge",
				type: "Challenge",
				title: "Firma Contrato",
				roles: ["client"],
				config: sigConfig,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "sig-challenge"),
			createEdge("sig-challenge", "end"),
		];
		return { nodes, edges };
	};

	it("generates a step.do for creating the signature request", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			challengeTimeout: { value: 72, unit: "hours" },
			templateId: "tpl-abc123",
			flow: "email_only",
			signers: [{ role: "Client", source: "case_role", caseRole: "client" }],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("CASES_SVC.createSignatureRequest");
		expect(result.code).toContain("firma-contrato-create");
		expect(result.code).toContain('"tpl-abc123"');
	});

	it("generates a waitForEvent for signature_signed", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			challengeTimeout: { value: 24, unit: "hours" },
			templateId: "tpl-xyz",
			flow: "embedded",
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('"signature_signed"');
		expect(result.code).toContain('"24 hours"');
	});

	it("emits the correct flow value", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl-sms",
			flow: "email_and_sms",
			challengeTimeout: { value: 3, unit: "days" },
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('"email_and_sms"');
	});

	it("interpolates templateId expression", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "${someForm.contractTemplateId}",
			flow: "email_only",
			challengeTimeout: { value: 48, unit: "hours" },
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("someForm");
	});

	it("emits custom fields", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl-abc",
			flow: "email_only",
			challengeTimeout: { value: 12, unit: "hours" },
			signers: [],
			customFields: [
				{
					apiId: "loanAmount",
					name: "loanAmount",
					value: "${someForm.amount}",
					source: "discovered",
				},
			],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("loanAmount");
	});

	it("emits signer with case_role source", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			challengeTimeout: { value: 24, unit: "hours" },
			signers: [{ role: "Client", source: "case_role", caseRole: "client" }],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('"case_role"');
		expect(result.code).toContain('"client"');
	});

	it("marks output variable with signed property on all_signed", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			challengeTimeout: { value: 24, unit: "hours" },
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("signed: true");
		expect(result.code).toContain("signed: false");
		expect(result.code).toContain("timedOut: true");
	});

	it("uses this.env.CASES_SVC (not bare env) and event-scoped vars for caseId and instanceId", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			challengeTimeout: { value: 24, unit: "hours" },
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		// Must use this.env - bare `env` is not in scope inside the run method
		expect(result.code).toContain("this.env.CASES_SVC.createSignatureRequest");
		expect(result.code).not.toMatch(
			/(?<!\.)env\.CASES_SVC\.createSignatureRequest/,
		);
		// caseId must come from event.payload, not a bare `caseId` variable
		expect(result.code).toContain("event.payload.caseId");
		// instanceId must come from event, not a bare `instanceId` variable
		expect(result.code).toContain("event.instanceId");

		// Scope the "no bare variable" checks to the createSignatureRequest call
		// itself: the (unrelated) waitForEventDurable helper legitimately uses
		// plain `caseId`/`instanceId` parameters via shorthand properties when
		// forwarding a stale-step notification.
		const createIdx = result.code.indexOf(
			"this.env.CASES_SVC.createSignatureRequest({",
		);
		const createCallBlock = result.code.slice(createIdx, createIdx + 200);
		expect(createCallBlock).not.toMatch(/caseId,\s*\n/);
		expect(createCallBlock).not.toMatch(/workflowInstanceId: instanceId,/);
		expect(createCallBlock).toContain("caseId: event.payload.caseId");
		expect(createCallBlock).toContain("workflowInstanceId: event.instanceId");
	});

	it("includes createSignatureRequest in WorkflowEnv interface when signature challenge present", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("createSignatureRequest");
	});

	it("uses acceptance flow for challengeType === 'acceptance'", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "acc-challenge",
				type: "Challenge",
				title: "Aceptar",
				roles: ["client"],
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 5, unit: "minutes" },
					deliveryMethod: "none",
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "acc-challenge"),
			createEdge("acc-challenge", "end"),
		];
		const result = generateWorkflowCode(nodes, edges);
		// Acceptance challenge should NOT contain signature-specific code
		expect(result.code).not.toContain("CASES_SVC.createSignatureRequest");
		expect(result.code).toContain("accepted");
	});

	it("generates waitForEvent(signature_acceptance) BEFORE createSignatureRequest", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			challengeTimeout: { value: 24, unit: "hours" },
			templateId: "tpl-accept-test",
			flow: "email_only",
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);

		expect(result.code).toContain('"signature_acceptance"');
		expect(result.code).toContain('"signature_signed"');

		// signature_acceptance wait must appear before createSignatureRequest
		const acceptIdx = result.code.indexOf('"signature_acceptance"');
		const createIdx = result.code.indexOf("CASES_SVC.createSignatureRequest");
		expect(acceptIdx).toBeGreaterThanOrEqual(0);
		expect(createIdx).toBeGreaterThanOrEqual(0);
		expect(acceptIdx).toBeLessThan(createIdx);
	});

	it("wraps createSignatureRequest and signature_signed inside if (_accepted)", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);

		// The accepted guard variable must be present and the create step must be
		// inside the if block (after the accepted check)
		expect(result.code).toContain("Accepted");
		const acceptedCheckIdx = result.code.indexOf("Accepted");
		const createIdx = result.code.indexOf("CASES_SVC.createSignatureRequest");
		expect(acceptedCheckIdx).toBeLessThan(createIdx);
	});

	it("generates rejected: true output in the else (rejection) branch", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("rejected: true");
		expect(result.code).toContain("rejected: false");
	});

	it("hoists acceptVar (_AcceptEvt) for signature challenge nodes", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		// The accept event variable must be declared with let at the top of run()
		expect(result.code).toMatch(/let _\w+AcceptEvt.*=.*null/);
	});

	it("hoists outputVar with signed type (not accepted type) for signature challenges", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		// Output var type must use `signed` field, not `accepted`
		expect(result.code).toContain("signed: boolean");
		expect(result.code).toContain("rejected: boolean");
		// The acceptance-type challenge has `accepted: boolean` in its type, but
		// since we have no acceptance challenge node here, it must not appear in
		// a `let` declaration
		expect(result.code).not.toMatch(/let \w+: \{ accepted: boolean/);
	});

	it("uses distinct step.do names for accept and sig progress calls", () => {
		const { nodes, edges } = makeSignatureWorkflow({
			challengeType: "signature",
			templateId: "tpl",
			flow: "email_only",
			signers: [],
			customFields: [],
		});
		const result = generateWorkflowCode(nodes, edges);
		// The accept progress step must use the "-accept" suffix to avoid
		// collision with the signature_signed waiting_event progress step
		expect(result.code).toContain("waiting_event-accept");
		expect(result.code).toContain("waiting_event-sig");
	});
});

// ─── Signature Challenge branching (2 outgoing edges) ─────────────────────────

describe("generateWorkflowCode — Signature Challenge branching", () => {
	function makeSignatureBranchWorkflow() {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "sig",
				type: "Challenge",
				title: "Firma",
				roles: ["client"],
				config: {
					challengeType: "signature",
					challengeTimeout: { value: 72, unit: "hours" },
					templateId: "tpl-branch",
					flow: "email_only",
					signers: [],
					customFields: [],
				},
			}),
			createNode({ id: "ok", type: "End", title: "Aprobado" }),
			createNode({ id: "reject", type: "Reject", title: "Rechazado" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "sig"),
			createEdge("sig", "ok", { fromPort: "top" }),
			createEdge("sig", "reject", { fromPort: "bottom" }),
		];
		return { nodes, edges };
	}

	it("uses if (outputVar.signed) for the top branch", () => {
		const { nodes, edges } = makeSignatureBranchWorkflow();
		const result = generateWorkflowCode(nodes, edges);
		// The positive branch discriminator must use .signed, NOT .accepted
		expect(result.code).toMatch(/if\s*\(\S+\.signed\)/);
		expect(result.code).not.toMatch(/if\s*\(\S+\.accepted\)/);
	});

	it("normalizes timed-out event to signed: false, timedOut: true", () => {
		const { nodes, edges } = makeSignatureBranchWorkflow();
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("timedOut: true");
		expect(result.code).toContain("timedOut: false");
	});

	it("normalizes negative payload to declined/canceled/errored fields", () => {
		const { nodes, edges } = makeSignatureBranchWorkflow();
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain(
			'declined: _sigEvtPayload?.reason === "declined"',
		);
		expect(result.code).toContain(
			'canceled: _sigEvtPayload?.reason === "canceled"',
		);
		expect(result.code).toContain(
			'errored: _sigEvtPayload?.reason === "errored"',
		);
	});

	it("acceptance challenge with 2 branches still uses .accepted", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "acc",
				type: "Challenge",
				title: "Aceptar",
				roles: ["client"],
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 5, unit: "minutes" },
					deliveryMethod: "none",
				},
			}),
			createNode({ id: "ok", type: "End", title: "Aprobado" }),
			createNode({ id: "reject", type: "Reject", title: "Rechazado" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "acc"),
			createEdge("acc", "ok", { fromPort: "top" }),
			createEdge("acc", "reject", { fromPort: "bottom" }),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toMatch(/if\s*\(\S+\.accepted\)/);
		expect(result.code).not.toMatch(/if\s*\(\S+\.signed\)/);
	});
});

describe("generateWorkflowCode – API body: raw-xml", () => {
	it("generates raw XML body with Content-Type: application/xml", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "raw-xml",
				rawXml: "<request><loanId>12345</loanId></request>",
			},
		});
		expect(result.code).toContain(
			'headers["Content-Type"] = "application/xml"',
		);
		expect(result.code).toContain("body:");
		expect(result.code).toContain("<loanId>12345</loanId>");
	});

	it("does not set application/json when mode is raw-xml", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "raw-xml",
				rawXml: "<root/>",
			},
		});
		expect(result.code).not.toContain("application/json");
		expect(result.code).toContain("application/xml");
	});

	it("expands ${node-X.prop} tokens inside raw XML body", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "raw-xml",
				rawXml: "<request><id>${node-123.id}</id></request>",
			},
		});
		expect(result.code).toContain("${node_123.id}");
		expect(result.code).not.toContain("${node-123.id}");
	});

	it("expands ${secret.VAR} tokens inside raw XML body", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "raw-xml",
				rawXml: "<auth><key>${secret.API_KEY}</key></auth>",
			},
		});
		expect(result.code).toContain("${this.env.API_KEY}");
		expect(result.code).not.toContain("secret.API_KEY");
	});

	it("throws at code-generation time for malformed XML", () => {
		expect(() =>
			genApi({
				method: "POST",
				bodyConfig: {
					mode: "raw-xml",
					rawXml: "<unclosed>",
				},
			}),
		).toThrow(/malformed XML/i);
	});

	it("throws at code-generation time for invalid JSON in raw-json mode", () => {
		expect(() =>
			genApi({
				method: "POST",
				bodyConfig: {
					mode: "raw-json",
					rawJson: '{"broken": }',
				},
			}),
		).toThrow(/invalid JSON/i);
	});

	it("does not throw for raw-json with workflow tokens that become valid after substitution", () => {
		expect(() =>
			genApi({
				method: "POST",
				bodyConfig: {
					mode: "raw-json",
					rawJson: '{"loanId": "${node-1.loanId}", "amount": 100}',
				},
			}),
		).not.toThrow();
	});

	it("does not throw for raw-xml with workflow tokens", () => {
		expect(() =>
			genApi({
				method: "POST",
				bodyConfig: {
					mode: "raw-xml",
					rawXml: "<req><id>${node-1.id}</id></req>",
				},
			}),
		).not.toThrow();
	});

	it("uses application/json for raw-json mode", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "raw-json",
				rawJson: '{"a": 1}',
			},
		});
		expect(result.code).toContain(
			'headers["Content-Type"] = "application/json"',
		);
	});

	it("uses application/json for field-mapping mode", () => {
		const result = genApi({
			method: "POST",
			bodyConfig: {
				mode: "field-mapping",
				fieldMappings: [{ sourceExpression: "${node-1.x}", targetKey: "x" }],
			},
		});
		expect(result.code).toContain(
			'headers["Content-Type"] = "application/json"',
		);
	});
});

describe("NLS node code generation", () => {
	function makeNlsWorkflow(nlsConfig: NLSNodeConfig) {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "nls-1",
				type: "NLS",
				title: "Create Loan",
				config: nlsConfig as unknown as Record<string, unknown>,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "nls-1"),
			createEdge("nls-1", "end"),
		];
		return { nodes, edges };
	}

	it("should generate PROXY_SVC binding in WorkflowEnv when NLS node present", () => {
		const cfg: NLSNodeConfig = {
			functionId: "createLoan",
			fields: [],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("PROXY_SVC");
		expect(result.code).toContain("nlsCreateLoan");
		expect(result.code).toContain("nlsCancelLoan");
		expect(result.code).toContain("nlsGetAmortization");
	});

	it("should NOT include PROXY_SVC when no NLS nodes exist", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).not.toContain("PROXY_SVC");
	});

	it("should generate RPC call for createLoan with field interpolation", () => {
		const cfg: NLSNodeConfig = {
			functionId: "createLoan",
			fields: [
				{
					fieldId: "loanNumber",
					value: "${start.loanNum}",
					source: "discovered",
				},
				{ fieldId: "source", value: "PORTAL", source: "discovered" },
			],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("nlsCreateLoan");
		expect(result.code).toContain("bearerToken");
		expect(result.code).toContain("_nlsBody");
		expect(result.code).toContain('"loanNumber"');
		expect(result.code).toContain('"source"');
	});

	it("should auto-inject an allocated loan number into _nlsBody for createLoan when not mapped", () => {
		const cfg: NLSNodeConfig = {
			functionId: "createLoan",
			fields: [{ fieldId: "source", value: "PORTAL", source: "discovered" }],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain(
			'_nlsBody["loanNumber"] = await this.env.CASES_SVC.allocateLoanNumber(event.payload.caseId as string);',
		);
		expect(result.code).toContain(
			"allocateLoanNumber: (caseId: string) => Promise<string>;",
		);
	});

	it("should auto-inject productCode into _nlsBody for createLoan when not mapped", () => {
		const cfg: NLSNodeConfig = {
			functionId: "createLoan",
			fields: [{ fieldId: "source", value: "PORTAL", source: "discovered" }],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain(
			'_nlsBody["productCode"] = event.payload.productCode as string;',
		);
		expect(result.code).toContain(
			'_nlsBody["caseId"] = event.payload.caseId as string;',
		);
	});

	it("does not inject caseId for an NLS call other than createLoan", () => {
		const cfg: NLSNodeConfig = {
			functionId: "getLoan",
			fields: [{ fieldId: "loanNumber", value: "1", source: "discovered" }],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).not.toContain('_nlsBody["caseId"]');
	});

	it("should auto-inject createdAt from the case for createLoan when not mapped", () => {
		const cfg: NLSNodeConfig = {
			functionId: "createLoan",
			fields: [{ fieldId: "source", value: "PORTAL", source: "discovered" }],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain(
			'_nlsBody["createdAt"] = event.payload.caseCreatedAt as string | undefined;',
		);
	});

	it("should NOT duplicate the createdAt injection when the node already maps it", () => {
		const cfg: NLSNodeConfig = {
			functionId: "createLoan",
			fields: [
				{
					fieldId: "createdAt",
					value: "${start.createdAt}",
					source: "discovered",
				},
			],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		const occurrences = (result.code.match(/_nlsBody\["createdAt"\]/g) ?? [])
			.length;
		expect(occurrences).toBe(1);
		expect(result.code).not.toContain("caseCreatedAt");
	});

	it("should NOT duplicate the productCode injection when the node already maps it", () => {
		const cfg: NLSNodeConfig = {
			functionId: "createLoan",
			fields: [
				{
					fieldId: "productCode",
					value: "${start.productCode}",
					source: "discovered",
				},
			],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		const occurrences = (result.code.match(/_nlsBody\["productCode"\]/g) ?? [])
			.length;
		expect(occurrences).toBe(1);
		expect(result.code).not.toContain(
			'_nlsBody["productCode"] = event.payload.productCode as string;',
		);
	});

	it("should NOT duplicate the loanNumber injection when the node already maps it", () => {
		const cfg: NLSNodeConfig = {
			functionId: "createLoan",
			fields: [
				{
					fieldId: "loanNumber",
					value: "${start.myLoanNumber}",
					source: "discovered",
				},
			],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		const occurrences = (result.code.match(/_nlsBody\["loanNumber"\]/g) ?? [])
			.length;
		expect(occurrences).toBe(1);
		expect(result.code).not.toContain(
			'_nlsBody["loanNumber"] = await this.env.CASES_SVC.allocateLoanNumber',
		);
	});

	it("should NOT inject a loan number or productCode for non-createLoan NLS functions", () => {
		const cfg: NLSNodeConfig = {
			functionId: "cancelLoan",
			fields: [{ fieldId: "loanNumber", value: "99", source: "discovered" }],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 0,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).not.toContain("allocateLoanNumber");
		expect(result.code).not.toContain("productCode");
		expect(result.code).not.toContain("caseCreatedAt");
	});

	it("should generate RPC call for getAmortization", () => {
		const cfg: NLSNodeConfig = {
			functionId: "getAmortization",
			fields: [{ fieldId: "loanNumber", value: "12345", source: "discovered" }],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 1,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 60000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("nlsGetAmortization");
		expect(result.code).toContain("retries");
		expect(result.code).toContain("limit: 1");
	});

	it("should generate try/catch for return-to-checkpoint", () => {
		const cfg: NLSNodeConfig = {
			functionId: "cancelLoan",
			fields: [{ fieldId: "loanNumber", value: "99", source: "discovered" }],
			failureHandling: {
				onFailure: "return-to-checkpoint",
				maxRetries: 2,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "cp-1",
				type: "Checkpoint",
				title: "Checkpoint",
				config: { checkpointType: "normal" },
			}),
			createNode({
				id: "nls-1",
				type: "NLS",
				title: "Cancel Loan",
				config: cfg as unknown as Record<string, unknown>,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
			createNode({
				id: "rej",
				type: "Reject",
				title: "Rechazado",
				config: { allowRetry: true, maxRetries: 2 },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp-1"),
			createEdge("cp-1", "nls-1"),
			createEdge("nls-1", "end"),
			createEdge("rej", "cp-1"),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("nlsCancelLoan");
		expect(result.code).toContain("catch (_nlsErr)");
		expect(result.code).toMatch(/continue retry_\w+;/);
	});

	it("should place step.do config BEFORE callback when maxRetries > 0 (NLS findPrequalificationMatches)", () => {
		const cfg: NLSNodeConfig = {
			functionId: "findPrequalificationMatches",
			fields: [
				{ fieldId: "phone", value: "${start.phone}", source: "discovered" },
			],
			failureHandling: {
				onFailure: "continue",
				maxRetries: 1,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 30000,
			},
		};
		const { nodes, edges } = makeNlsWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);

		// Config (retries) must appear BEFORE the async callback in the main step
		// step.do("create-loan", { retries: {...}, ... }, async () => { ... })
		const stepDoIdx = result.code.indexOf('step.do("create-loan"');
		const configIdx = result.code.indexOf("retries:", stepDoIdx);
		const callbackIdx = result.code.indexOf("async () => {", stepDoIdx);
		expect(configIdx).toBeGreaterThan(-1);
		expect(configIdx).toBeLessThan(callbackIdx);
		expect(result.code).toContain("limit: 1");
		expect(result.code).toContain('timeout: "30 seconds"');
		expect(result.code).toContain("findPrequalificationMatches");
		// Result must be wrapped in { matches } to match output schema
		expect(result.code).toContain("{ matches: _matches }");
		// Should NOT generate a _loan-node step (not loan data)
		expect(result.code).not.toContain("updateCaseLoanData");
	});
});

// ---------------------------------------------------------------------------
// Pre-qualification variable rewriting
// Verifies that tokens under start.prequalification.* resolve to
// event.payload.prequalification.* in the generated TypeScript.
// ---------------------------------------------------------------------------

describe("prequalification variable token rewriting", () => {
	// Use SMS channel (body field) so both token assertions resolve to a single
	// processed field. Email channel only processes `subject`; SMS processes `body`.

	it("rewrites start.prequalification.preApprovalResult to event.payload.prequalification.preApprovalResult", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({
				id: "msg",
				type: "Message",
				title: "Result",
				config: {
					channel: "sms",
					body: "Bucket: ${start.prequalification.preApprovalResult} / V4: ${start.prequalification.scoreCardV4}",
				},
			}),
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "msg"),
			createEdge("msg", "end"),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain(
			"event.payload.prequalification.preApprovalResult",
		);
		expect(result.code).toContain("event.payload.prequalification.scoreCardV4");
	});

	it("rewrites start.prequalification.bureau.fico to event.payload.prequalification.bureau.fico", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({
				id: "msg",
				type: "Message",
				title: "Bureau",
				config: {
					channel: "sms",
					body: "FICO: ${start.prequalification.bureau.fico} / Bankruptcy: ${start.prequalification.bureau.bankruptcyColor}",
				},
			}),
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "msg"),
			createEdge("msg", "end"),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("event.payload.prequalification.bureau.fico");
		expect(result.code).toContain(
			"event.payload.prequalification.bureau.bankruptcyColor",
		);
	});

	it("rewrites mixed prequalification and regular case variables", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Start" }),
			createNode({
				id: "msg",
				type: "Message",
				title: "Mix",
				config: {
					channel: "sms",
					body: "${start.clientName} bucket:${start.prequalification.preApprovalResult} fico:${start.prequalification.bureau.fico} city:${start.clientAddress.city}",
				},
			}),
			createNode({ id: "end", type: "End", title: "End" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "msg"),
			createEdge("msg", "end"),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("event.payload.clientName");
		expect(result.code).toContain(
			"event.payload.prequalification.preApprovalResult",
		);
		expect(result.code).toContain("event.payload.prequalification.bureau.fico");
		expect(result.code).toContain("event.payload.clientAddress.city");
	});
});

// ---------------------------------------------------------------------------
// ExternalLink node code generation
// ---------------------------------------------------------------------------

describe("ExternalLink node code generation", () => {
	it("should generate dispatchExternalLink call in form mode", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "el1",
				type: "ExternalLink",
				title: "Link Externo",
				config: {
					mode: "form",
					linkTtl: { value: 48, unit: "hours" },
					recipient: {
						source: "variable",
						emailExpression: "${start.clientEmail}",
						nameExpression: "${start.clientName}",
					},
					channels: ["email"],
					formConfig: { formId: "form-abc", formVersion: 2 },
					emailConfig: {
						templateName: "my-form-template",
						subject: "Please fill: ${start.clientName}",
						mergeVars: [
							{ key: "NOMBRE", value: "${start.clientName}" },
							{ key: "STATIC", value: "hello" },
						],
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [createEdge("start", "el1"), createEdge("el1", "end")];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("dispatchExternalLink");
		expect(result.code).toContain('mode: "form"');
		expect(result.code).toContain('formId: "form-abc"');
		expect(result.code).toContain("formVersion: 2");
		expect(result.code).toContain('templateName: "my-form-template"');
		expect(result.code).toContain("NOMBRE:");
		expect(result.code).toContain("STATIC:");
		expect(result.code).toContain("external-form-link-externo");
		expect(result.code).toContain("ttlSeconds: 172800");
	});

	it("should always capture form payload even without an outputSchema configured", () => {
		// Regression: without outputSchema the result was discarded ({_status, _type} only).
		// ExternalLink form mode must ALWAYS persist the submitted payload so it
		// appears in WorkflowNodeOutputs in the cases frontend.
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "elForm",
				type: "ExternalLink",
				title: "Formulario Externo",
				config: {
					mode: "form",
					linkTtl: { value: 24, unit: "hours" },
					recipient: {
						source: "variable",
						emailExpression: "${start.email}",
					},
					channels: ["email"],
					formConfig: { formId: "form-xyz" },
					emailConfig: { templateName: "tpl", subject: "Fill it" },
					// Note: no outputSchema key — should still capture
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [createEdge("start", "elForm"), createEdge("elForm", "end")];
		const result = generateWorkflowCode(nodes, edges);
		// Must assign the waitForEvent result to a variable (not discard it)
		expect(result.code).toContain("const formularioExterno =");
		// Must pass that variable to updateCaseObject (NOT just {_status, _type})
		expect(result.code).not.toContain(
			'_status: "completed", _type: "ExternalLink"',
		);
		// Variable name is derived from node title: "formularioExterno"
		expect(result.code).toContain("formularioExterno");
	});

	it("should generate challenge mode with waitForEvent and result branching", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "elc",
				type: "ExternalLink",
				title: "Challenge Externo",
				config: {
					mode: "challenge",
					linkTtl: { value: 24, unit: "hours" },
					recipient: {
						source: "variable",
						emailExpression: "${start.email}",
						phoneExpression: "${start.phone}",
					},
					channels: ["email", "sms"],
					challengeConfig: {
						challengeType: "acceptance",
						timeout: { value: 30, unit: "minutes" },
					},
					emailConfig: { templateName: "challenge-tpl", subject: "Approve" },
					smsConfig: { body: "Click: {{URL}}" },
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
			createNode({ id: "rej", type: "Reject", title: "Rechazado" }),
		];
		const edges = [
			createEdge("start", "elc"),
			createEdge("elc", "end", { label: "accepted", fromPort: "top" }),
			createEdge("elc", "rej", { label: "rejected", fromPort: "bottom" }),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('mode: "challenge"');
		expect(result.code).toContain("external-acceptance-challenge-externo");
		expect(result.code).toContain("waitForEvent");
		expect(result.code).toContain("challengeConfig:");
		expect(result.code).toContain('templateName: "challenge-tpl"');
		expect(result.code).toContain("smsBody:");
		expect(result.code).toContain("let _challengeExternoEvt");
		expect(result.code).toContain("let challengeExterno:");
	});

	it("should emit urlVarName in emailConfig when explicitly set", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "el2",
				type: "ExternalLink",
				title: "Link Custom URL",
				config: {
					mode: "form",
					linkTtl: { value: 24, unit: "hours" },
					recipient: {
						source: "variable",
						emailExpression: "${start.clientEmail}",
					},
					channels: ["email"],
					formConfig: { formId: "form-url" },
					emailConfig: {
						templateName: "my-tpl",
						subject: "Complete form",
						mergeVars: [],
						urlVarName: "LINK",
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [createEdge("start", "el2"), createEdge("el2", "end")];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('urlVarName: "LINK"');
	});

	it("should not emit urlVarName when it is undefined (defaults to URL server-side)", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "el3",
				type: "ExternalLink",
				title: "Link Default URL",
				config: {
					mode: "form",
					linkTtl: { value: 24, unit: "hours" },
					recipient: {
						source: "variable",
						emailExpression: "${start.clientEmail}",
					},
					channels: ["email"],
					formConfig: { formId: "form-def" },
					emailConfig: {
						templateName: "my-tpl",
						subject: "Complete form",
						mergeVars: [],
						// urlVarName deliberately omitted
					},
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [createEdge("start", "el3"), createEdge("el3", "end")];
		const result = generateWorkflowCode(nodes, edges);
		// urlVarName not set → should not appear in generated code
		expect(result.code).not.toContain("urlVarName");
	});

	it("should generate SMS-only ExternalLink without emailConfig", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "smsonly",
				type: "ExternalLink",
				title: "SMS Only",
				config: {
					mode: "form",
					linkTtl: { value: 2, unit: "days" },
					recipient: {
						source: "variable",
						phoneExpression: "${start.phone}",
					},
					channels: ["sms"],
					formConfig: { formId: "form-x" },
					smsConfig: { body: "Hola, tu link: {{URL}}" },
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges = [
			createEdge("start", "smsonly"),
			createEdge("smsonly", "end"),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("dispatchExternalLink");
		expect(result.code).toContain('channels: ["sms"]');
		expect(result.code).toContain("smsBody:");
		expect(result.code).not.toContain("templateName:");
		// TTL: 2 days = 48 hours = 172800 seconds
		expect(result.code).toContain("ttlSeconds: 172800");
	});

	it("should serialize pullType in challengeConfig when provided", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "elpt",
				type: "ExternalLink",
				title: "T&C Hard Pull",
				config: {
					mode: "challenge",
					linkTtl: { value: 24, unit: "hours" },
					recipient: {
						source: "variable",
						emailExpression: "${start.email}",
					},
					channels: ["email"],
					challengeConfig: {
						challengeType: "acceptance",
						timeout: { value: 15, unit: "minutes" },
						pullType: "hard",
					},
					emailConfig: { templateName: "tc-tpl" },
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
			createNode({ id: "rej", type: "Reject", title: "Rechazado" }),
		];
		const edges = [
			createEdge("start", "elpt"),
			createEdge("elpt", "end", { label: "accepted", fromPort: "top" }),
			createEdge("elpt", "rej", { label: "rejected", fromPort: "bottom" }),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('"pullType":"hard"');
		expect(result.code).toContain('"challengeType":"acceptance"');
		expect(result.code).toContain("challengeConfig:");
	});

	it("should not include pullType in challengeConfig when not set", () => {
		const nodes = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "elnp",
				type: "ExternalLink",
				title: "Challenge No Pull",
				config: {
					mode: "challenge",
					linkTtl: { value: 24, unit: "hours" },
					recipient: {
						source: "variable",
						emailExpression: "${start.email}",
					},
					channels: ["email"],
					challengeConfig: {
						challengeType: "acceptance",
						timeout: { value: 5, unit: "minutes" },
					},
					emailConfig: { templateName: "basic-tpl" },
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
			createNode({ id: "rej", type: "Reject", title: "Rechazado" }),
		];
		const edges = [
			createEdge("start", "elnp"),
			createEdge("elnp", "end", { label: "accepted", fromPort: "top" }),
			createEdge("elnp", "rej", { label: "rejected", fromPort: "bottom" }),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("challengeConfig:");
		expect(result.code).not.toContain("pullType");
	});
});

// ---------------------------------------------------------------------------
// Blank / whitespace-only Decision condition
// ---------------------------------------------------------------------------
describe("Decision node with blank/whitespace condition", () => {
	const buildBlankConditionNodes = (): WorkflowNode[] => [
		createNode({ id: "start", type: "Start", title: "Inicio" }),
		createNode({
			id: "decision",
			type: "Decision",
			title: "Blank Decision",
			config: { condition: "   " },
		}),
		createNode({ id: "end", type: "End", title: "Fin" }),
	];

	const buildBlankConditionEdges = (): WorkflowEdge[] => [
		createEdge("start", "decision"),
		createEdge("decision", "end", { fromPort: "top" }),
	];

	it("does not emit an empty if() for whitespace-only condition", () => {
		const { code } = generateWorkflowCode(
			buildBlankConditionNodes(),
			buildBlankConditionEdges(),
		);
		expect(code).not.toMatch(/if\s*\(\s*\)/);
	});

	it("emits a comment placeholder for whitespace-only condition", () => {
		const { code } = generateWorkflowCode(
			buildBlankConditionNodes(),
			buildBlankConditionEdges(),
		);
		expect(code).toContain("/* condition */");
	});

	it("validateNodeCodeSyntax reports error for blank condition", async () => {
		const { validateNodeCodeSyntax } = await import("./code-generator");
		const nodes = buildBlankConditionNodes();
		const result = await validateNodeCodeSyntax(nodes);
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.includes("condición definida"))).toBe(
			true,
		);
	});
});

// ---------------------------------------------------------------------------
// Multiple Reject nodes targeting the same Checkpoint
// ---------------------------------------------------------------------------
describe("Multiple Reject nodes targeting the same Checkpoint", () => {
	it("consolidates into one zone with shared retryVarName", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start" }),
			createNode({ id: "cp", type: "Checkpoint", title: "My CP" }),
			createNode({
				id: "rej1",
				type: "Reject",
				title: "Reject A",
				config: { allowRetry: true, maxRetries: 2 },
			}),
			createNode({
				id: "rej2",
				type: "Reject",
				title: "Reject B",
				config: { allowRetry: true, maxRetries: 5 },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp"),
			createEdge("rej1", "cp"),
			createEdge("rej2", "cp"),
		];
		const zones = detectRetryZones(nodes, edges);
		expect(zones).toHaveLength(1);
		expect(zones[0].rejectNodeIds).toContain("rej1");
		expect(zones[0].rejectNodeIds).toContain("rej2");
		expect(zones[0].maxRetries).toBe(5);
		expect(zones[0].unlimited).toBe(false);
	});

	it("becomes unlimited if any reject has maxRetries=0", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start" }),
			createNode({ id: "cp", type: "Checkpoint", title: "My CP" }),
			createNode({
				id: "rej1",
				type: "Reject",
				config: { allowRetry: true, maxRetries: 3 },
			}),
			createNode({
				id: "rej2",
				type: "Reject",
				config: { allowRetry: true, maxRetries: 0 },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp"),
			createEdge("rej1", "cp"),
			createEdge("rej2", "cp"),
		];
		const zones = detectRetryZones(nodes, edges);
		expect(zones).toHaveLength(1);
		expect(zones[0].unlimited).toBe(true);
	});

	it("generates code without undeclared retry variables", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "cp", type: "Checkpoint", title: "My CP" }),
			createNode({
				id: "decision",
				type: "Decision",
				title: "Check",
				config: { condition: "true" },
			}),
			createNode({
				id: "rej1",
				type: "Reject",
				title: "Reject A",
				config: { allowRetry: true, maxRetries: 3 },
			}),
			createNode({
				id: "rej2",
				type: "Reject",
				title: "Reject B",
				config: { allowRetry: true, maxRetries: 3 },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp"),
			createEdge("cp", "decision"),
			createEdge("decision", "end", { fromPort: "top" }),
			createEdge("decision", "rej1", { fromPort: "bottom" }),
			createEdge("rej1", "cp"),
			createEdge("rej2", "cp"),
		];
		const { code } = generateWorkflowCode(nodes, edges);
		const varMatch = code.match(/for\s*\(let (\w+) = 0/);
		expect(varMatch).not.toBeNull();
		const retryVar = varMatch![1];
		const allContinues = [...code.matchAll(/continue (\w+);/g)];
		for (const m of allContinues) {
			expect(m[1]).toBe(retryVar);
		}
	});
});

// ---------------------------------------------------------------------------
// Nested Checkpoints (retry zones within retry zones)
// ---------------------------------------------------------------------------
describe("Nested Checkpoints (nested retry zones)", () => {
	it("detects two separate zones for nested checkpoints", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start" }),
			createNode({ id: "cp-outer", type: "Checkpoint", title: "Outer CP" }),
			createNode({ id: "cp-inner", type: "Checkpoint", title: "Inner CP" }),
			createNode({
				id: "rej-outer",
				type: "Reject",
				config: { allowRetry: true, maxRetries: 2 },
			}),
			createNode({
				id: "rej-inner",
				type: "Reject",
				config: { allowRetry: true, maxRetries: 3 },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp-outer"),
			createEdge("cp-outer", "cp-inner"),
			createEdge("rej-outer", "cp-outer"),
			createEdge("rej-inner", "cp-inner"),
		];
		const zones = detectRetryZones(nodes, edges);
		expect(zones).toHaveLength(2);
		const outerZone = zones.find((z) => z.checkpointNodeId === "cp-outer");
		const innerZone = zones.find((z) => z.checkpointNodeId === "cp-inner");
		expect(outerZone).toBeDefined();
		expect(innerZone).toBeDefined();
		expect(outerZone!.retryVarName).not.toBe(innerZone!.retryVarName);
	});

	it("generates nested labeled for loops with distinct continue targets", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "cp-outer",
				type: "Checkpoint",
				title: "Outer CP",
			}),
			createNode({
				id: "cp-inner",
				type: "Checkpoint",
				title: "Inner CP",
			}),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Inner Challenge",
				config: { challengeType: "acceptance" },
			}),
			createNode({
				id: "rej-inner",
				type: "Reject",
				title: "Inner Reject",
				config: { allowRetry: true, maxRetries: 3 },
			}),
			createNode({
				id: "rej-outer",
				type: "Reject",
				title: "Outer Reject",
				config: { allowRetry: true, maxRetries: 2 },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp-outer"),
			createEdge("cp-outer", "cp-inner"),
			createEdge("cp-inner", "challenge"),
			createEdge("challenge", "end", { fromPort: "top" }),
			createEdge("challenge", "rej-inner", { fromPort: "bottom" }),
			createEdge("rej-inner", "cp-inner"),
			createEdge("rej-outer", "cp-outer"),
		];
		const { code } = generateWorkflowCode(nodes, edges);

		const labeledLoops = [...code.matchAll(/(\w+):\s*for\s*\(let (\w+)/g)];
		expect(labeledLoops.length).toBeGreaterThanOrEqual(2);

		for (const m of labeledLoops) {
			expect(m[1]).toBe(m[2]);
		}

		const continues = [...code.matchAll(/continue (\w+);/g)];
		const labels = new Set(labeledLoops.map((m) => m[1]));
		for (const c of continues) {
			expect(labels.has(c[1])).toBe(true);
		}
	});
});

// ---------------------------------------------------------------------------
// Multiple Checkpoints with the same title (duplicate label prevention)
// ---------------------------------------------------------------------------
describe("Multiple Checkpoints with identical titles", () => {
	it("generates unique retryVarNames when checkpoints share the same title", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "cp1", type: "Checkpoint", title: "Checkpoint" }),
			createNode({ id: "cp2", type: "Checkpoint", title: "Checkpoint" }),
			createNode({ id: "cp3", type: "Checkpoint", title: "Checkpoint" }),
			createNode({
				id: "rej1",
				type: "Reject",
				title: "Rej 1",
				config: { allowRetry: true, maxRetries: 2 },
			}),
			createNode({
				id: "rej2",
				type: "Reject",
				title: "Rej 2",
				config: { allowRetry: true, maxRetries: 3 },
			}),
			createNode({
				id: "rej3",
				type: "Reject",
				title: "Rej 3",
				config: { allowRetry: true, maxRetries: 1 },
			}),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp1"),
			createEdge("rej1", "cp1"),
			createEdge("rej2", "cp2"),
			createEdge("rej3", "cp3"),
		];
		const zones = detectRetryZones(nodes, edges);
		expect(zones).toHaveLength(3);

		const varNames = zones.map((z) => z.retryVarName);
		const unique = new Set(varNames);
		expect(unique.size).toBe(3);
	});

	it("generates valid code without duplicate labels for same-title checkpoints", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "cp1", type: "Checkpoint", title: "Checkpoint" }),
			createNode({
				id: "challenge1",
				type: "Challenge",
				title: "Challenge 1",
				config: { challengeType: "acceptance" },
			}),
			createNode({
				id: "rej1",
				type: "Reject",
				title: "Rej 1",
				config: { allowRetry: true, maxRetries: 2 },
			}),
			createNode({ id: "cp2", type: "Checkpoint", title: "Checkpoint" }),
			createNode({
				id: "challenge2",
				type: "Challenge",
				title: "Challenge 2",
				config: { challengeType: "acceptance" },
			}),
			createNode({
				id: "rej2",
				type: "Reject",
				title: "Rej 2",
				config: { allowRetry: true, maxRetries: 3 },
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "cp1"),
			createEdge("cp1", "challenge1"),
			createEdge("challenge1", "end", { fromPort: "top" }),
			createEdge("challenge1", "rej1", { fromPort: "bottom" }),
			createEdge("rej1", "cp1"),
			createEdge("cp2", "challenge2"),
			createEdge("challenge2", "end", { fromPort: "top" }),
			createEdge("challenge2", "rej2", { fromPort: "bottom" }),
			createEdge("rej2", "cp2"),
		];
		const { code } = generateWorkflowCode(nodes, edges);

		const labeledLoops = [...code.matchAll(/(\w+):\s*for\s*\(let (\w+)/g)];
		const loopLabels = labeledLoops.map((m) => m[1]);
		const uniqueLabels = new Set(loopLabels);
		expect(uniqueLabels.size).toBe(loopLabels.length);
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// Challenge UI labels interpolation (Feature 3b)
// When a Challenge node has `config.labels`, the code-generator should emit
// a `step.do` block that calls `updateCaseObject` with the resolved labels
// BEFORE the `waitForEvent` call.
// ─────────────────────────────────────────────────────────────────────────────

describe("generateWorkflowCode – Challenge UI labels interpolation", () => {
	it("emits a labels update step before waitForEvent when labels are configured", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobacion",
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 24, unit: "hours" },
					labels: {
						prompt: "Please review and approve.",
						promptEs: "Por favor revisa y aprueba.",
						approveLabel: "Approve",
						approveLabelEs: "Aprobar",
						rejectLabel: "Reject",
						rejectLabelEs: "Rechazar",
					},
				},
			}),
			createNode({ id: "end-ok", type: "End", title: "Ok" }),
			createNode({ id: "end-ko", type: "Reject", title: "Rechazado" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end-ok", { fromPort: "top" }),
			createEdge("challenge", "end-ko", { fromPort: "bottom" }),
		];

		const { code } = generateWorkflowCode(nodes, edges);

		// A step.do block with the labels key should appear
		expect(code).toContain("_aprobacion-labels");
		// The prompt text should be emitted (as a literal or template string)
		expect(code).toContain("Please review and approve.");
		expect(code).toContain("Por favor revisa y aprueba.");
		// The labels step.do must appear BEFORE the waitForEventDurable call
		// (searched from the call site, not the helper's own definition,
		// which is hoisted above the class and would always come first).
		const labelStepIdx = code.indexOf("_aprobacion-labels");
		const waitForEventIdx = code.indexOf(
			"_aprobacionEvt = await waitForEventDurable(",
		);
		expect(labelStepIdx).toBeGreaterThanOrEqual(0);
		expect(waitForEventIdx).toBeGreaterThanOrEqual(0);
		expect(labelStepIdx).toBeLessThan(waitForEventIdx);
	});

	it("does not emit a labels step when no labels are configured", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Aprobacion",
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 24, unit: "hours" },
				},
			}),
			createNode({ id: "end-ok", type: "End", title: "Ok" }),
			createNode({ id: "end-ko", type: "Reject", title: "Rechazado" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end-ok", { fromPort: "top" }),
			createEdge("challenge", "end-ko", { fromPort: "bottom" }),
		];

		const { code } = generateWorkflowCode(nodes, edges);

		expect(code).not.toContain("_aprobacion-labels");
	});

	it("emits labels with variable tokens interpolated via template literals", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "challenge",
				type: "Challenge",
				title: "Review",
				config: {
					challengeType: "acceptance",
					challengeTimeout: { value: 24, unit: "hours" },
					labels: {
						prompt: "Hello ${start.clientName}, please approve.",
						promptEs: "Hola ${start.clientName}, por favor aprueba.",
					},
				},
			}),
			createNode({ id: "end-ok", type: "End", title: "Ok" }),
			createNode({ id: "end-ko", type: "Reject", title: "Rechazado" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "challenge"),
			createEdge("challenge", "end-ok", { fromPort: "top" }),
			createEdge("challenge", "end-ko", { fromPort: "bottom" }),
		];

		const { code } = generateWorkflowCode(nodes, edges);

		// The variable token ${start.clientName} should be emitted as a JS template literal
		expect(code).toContain("_review-labels");
		// The label value should contain template literal interpolation
		const promptIdx = code.indexOf("prompt");
		const clientNameIdx = code.indexOf("clientName");
		expect(promptIdx).toBeGreaterThanOrEqual(0);
		expect(clientNameIdx).toBeGreaterThanOrEqual(0);
	});
});

describe("generateWorkflowCode – error recording try/catch wrapper", () => {
	it("wraps Form nodes with try/catch calling recordInstanceError", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "form-1",
				type: "Form",
				title: "Solicitud",
				config: {
					formId: "f-abc",
					formVersion: 1,
					roles: ["user"],
					captureAs: null,
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "form-1"),
			createEdge("form-1", "end"),
		];

		const { code } = generateWorkflowCode(nodes, edges);

		expect(code).toContain("try {");
		expect(code).toContain("recordInstanceError");
		expect(code).toContain("WORKFLOW_SVC.recordInstanceError");
		expect(code).toContain("errorMessage:");
	});

	it("wraps API nodes with try/catch calling recordInstanceError", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "api-1",
				type: "API",
				title: "Consulta",
				config: {
					url: "https://api.example.com/check",
					method: "GET",
					auth: null,
					captureAs: null,
					mapFields: [],
				},
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "api-1"),
			createEdge("api-1", "end"),
		];

		const { code } = generateWorkflowCode(nodes, edges);

		expect(code).toContain("recordInstanceError");
	});

	it("does NOT wrap Start, End, Reject nodes with try/catch recordInstanceError", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];

		const { code } = generateWorkflowCode(nodes, edges);

		// No error recording for trivial start/end workflow
		expect(code).not.toContain("recordInstanceError");
	});
});

describe("GeneratePDF node code generation", () => {
	function makeGeneratePdfWorkflow(config: GeneratePdfNodeConfig) {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "generate-pdf-1",
				type: "GeneratePDF",
				title: "Generar Contrato",
				config: config as unknown as Record<string, unknown>,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "generate-pdf-1"),
			createEdge("generate-pdf-1", "end"),
		];
		return { nodes, edges };
	}

	it("should generate CASES_SVC.generatePdfDocument binding in WorkflowEnv when a GeneratePDF node is present", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("generatePdfDocument");
		expect(result.code).toContain("pdfTemplateId: string;");
		expect(result.code).toContain("fieldValues: Record<string, string>;");
	});

	it("should NOT include generatePdfDocument in WorkflowEnv when no GeneratePDF nodes exist", () => {
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [createEdge("start", "end")];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).not.toContain("generatePdfDocument");
	});

	it("should call CASES_SVC.generatePdfDocument with the selected template and case ID", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-ucc-1",
			fieldMappings: [],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("this.env.CASES_SVC.generatePdfDocument");
		expect(result.code).toContain('pdfTemplateId: "tpl-ucc-1"');
		expect(result.code).toContain("caseId: event.payload.caseId as string");
	});

	it("should build _pdfFieldValues from configured field mappings with variable interpolation", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [
				{ fieldName: "debtor_name", value: "${start.applicantName}" },
				{ fieldName: "amount", value: "1000" },
			],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("_pdfFieldValues");
		expect(result.code).toContain('_pdfFieldValues["debtor_name"]');
		expect(result.code).toContain('_pdfFieldValues["amount"] = "1000"');
	});

	it("should render null/undefined interpolated values as an empty string instead of the literal 'null' (regression)", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [
				{
					fieldName: "middle_name",
					value: "${start.roleContacts.org_manager.middleName}",
				},
			],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain(
			'_pdfFieldValues["middle_name"] = `${(start?.roleContacts?.org_manager?.middleName) ?? ""}`;',
		);
		expect(result.code).not.toContain(
			'_pdfFieldValues["middle_name"] = `${start.roleContacts.org_manager.middleName}`;',
		);
	});

	it("should NOT apply null-coalescing to field mapping values without variable references", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [{ fieldName: "static_field", value: "hello" }],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('_pdfFieldValues["static_field"] = "hello"');
		expect(result.code).not.toContain('?? ""');
	});

	it("should skip field mappings with an empty fieldName or value", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [
				{ fieldName: "", value: "orphan" },
				{ fieldName: "empty_value", value: "" },
				{ fieldName: "valid_field", value: "hello" },
			],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).not.toContain('_pdfFieldValues[""]');
		expect(result.code).not.toContain('_pdfFieldValues["empty_value"]');
		expect(result.code).toContain('_pdfFieldValues["valid_field"] = "hello"');
	});

	it("should capture the RPC result in a variable and persist it to the case object", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain("generarContrato");
		expect(result.code).toContain("updateCaseObject");
	});

	it("should pass pdfTemplateVersionId to the RPC when the node pins a version", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			pdfTemplateVersionId: "ver-2",
			fieldMappings: [],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('pdfTemplateVersionId: "ver-2"');
		expect(result.code).toContain("pdfTemplateVersionId?: string;");
	});

	it("should NOT pass pdfTemplateVersionId to the RPC when the node has no version pinned", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).not.toContain("pdfTemplateVersionId:");
	});

	it("should always pass workflowNodeId to the RPC", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('workflowNodeId: "generate-pdf-1"');
		expect(result.code).toContain("workflowNodeId: string;");
	});

	it("should pass visibilityRoles to the RPC when the node has them configured", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [],
		};
		const nodes: WorkflowNode[] = [
			createNode({ id: "start", type: "Start", title: "Inicio" }),
			createNode({
				id: "generate-pdf-1",
				type: "GeneratePDF",
				title: "Generar Contrato",
				visibilityRoles: ["credit_agent"],
				config: cfg as unknown as Record<string, unknown>,
			}),
			createNode({ id: "end", type: "End", title: "Fin" }),
		];
		const edges: WorkflowEdge[] = [
			createEdge("start", "generate-pdf-1"),
			createEdge("generate-pdf-1", "end"),
		];
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).toContain('visibilityRoles: ["credit_agent"]');
		expect(result.code).toContain("visibilityRoles?: string[];");
	});

	it("should NOT pass visibilityRoles to the RPC when the node has no visibilityRoles configured (back-compat)", () => {
		const cfg: GeneratePdfNodeConfig = {
			pdfTemplateId: "tpl-1",
			fieldMappings: [],
		};
		const { nodes, edges } = makeGeneratePdfWorkflow(cfg);
		const result = generateWorkflowCode(nodes, edges);
		expect(result.code).not.toContain("visibilityRoles:");
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// AI Name Match (internal RPC call type on the API node)
// ─────────────────────────────────────────────────────────────────────────────

describe("generateWorkflowCode – API node AI Name Match call type", () => {
	function makeAiNameMatchNode(config: Record<string, unknown> = {}) {
		return createNode({
			id: "api-1",
			type: "API",
			title: "Verify Owner",
			config: {
				callType: "ai-name-match",
				aiNameMatchConfig: {
					namesToVerify: [{ id: "n1", mode: "full", fullName: "John Smith" }],
					referenceNames: [{ id: "r1", mode: "full", fullName: "John Smith" }],
				},
				...config,
			},
		});
	}

	function genAiNameMatch(config: Record<string, unknown> = {}) {
		const node = makeAiNameMatchNode(config);
		const startNode = createNode({
			id: "start-1",
			type: "Start",
			title: "Start",
		});
		const endNode = createNode({ id: "end-1", type: "End", title: "End" });
		const nodes = [startNode, node, endNode];
		const edges: WorkflowEdge[] = [
			createEdge("start-1", "api-1"),
			createEdge("api-1", "end-1"),
		];
		return generateWorkflowCode(nodes, edges);
	}

	it("emits a call to this.env.PROXY_SVC.aiNameMatch instead of fetch", () => {
		const result = genAiNameMatch();
		expect(result.code).toContain("this.env.PROXY_SVC.aiNameMatch({");
		expect(result.code).toContain('namesToVerify: ["John Smith"]');
		expect(result.code).toContain('referenceNames: ["John Smith"]');
		expect(result.code).not.toContain("await fetch(");
	});

	it("does not emit URL/method/headers/auth code for the internal call type", () => {
		const result = genAiNameMatch({
			authConfig: { type: "bearer", bearerToken: "env:SOME_TOKEN" },
			customHeaders: [{ key: "X-Test", value: "1" }],
		});
		expect(result.code).not.toContain("Authorization");
		expect(result.code).not.toContain('headers["X-Test"]');
		expect(result.code).not.toContain("this.env.SOME_TOKEN");
	});

	it("emits a { fullName, label } object when a 'full' entry has a label", () => {
		const result = genAiNameMatch({
			aiNameMatchConfig: {
				namesToVerify: [{ id: "n1", mode: "full", fullName: "John Smith" }],
				referenceNames: [
					{
						id: "r1",
						mode: "full",
						fullName: "John Smith",
						label: "owner",
					},
				],
			},
		});
		expect(result.code).toContain(
			'referenceNames: [{ fullName: "John Smith", label: "owner" }]',
		);
	});

	it("emits a { firstName, lastName } object for a 'parts' entry, omitting unset middleName", () => {
		const result = genAiNameMatch({
			aiNameMatchConfig: {
				namesToVerify: [{ id: "n1", mode: "full", fullName: "John Smith" }],
				referenceNames: [
					{
						id: "r1",
						mode: "parts",
						firstName: "John",
						lastName: "Smith",
						label: "buyer",
					},
				],
			},
		});
		expect(result.code).toContain(
			'referenceNames: [{ firstName: "John", lastName: "Smith", label: "buyer" }]',
		);
	});

	it("includes middleName in a 'parts' entry when configured", () => {
		const result = genAiNameMatch({
			aiNameMatchConfig: {
				namesToVerify: [{ id: "n1", mode: "full", fullName: "John Smith" }],
				referenceNames: [
					{
						id: "r1",
						mode: "parts",
						firstName: "Maria",
						middleName: "C",
						lastName: "Lopez",
					},
				],
			},
		});
		expect(result.code).toContain(
			'referenceNames: [{ firstName: "Maria", lastName: "Lopez", middleName: "C" }]',
		);
	});

	it('interpolates ${node.prop} expressions in name entries null-safely with optional chaining (?. and ?? "")', () => {
		const result = genAiNameMatch({
			aiNameMatchConfig: {
				namesToVerify: [
					{ id: "n1", mode: "full", fullName: "${node-123.fullName}" },
				],
				referenceNames: [{ id: "r1", mode: "full", fullName: "John Smith" }],
			},
		});
		expect(result.code).toContain(
			'namesToVerify: [`${(node_123?.fullName) ?? ""}`]',
		);
		expect(result.code).not.toContain("${node-123.fullName}");
	});

	it("interpolates 'parts' expressions null-safely so a missing optional buyer2 doesn't render literal null/undefined", () => {
		const result = genAiNameMatch({
			aiNameMatchConfig: {
				namesToVerify: [{ id: "n1", mode: "full", fullName: "John Smith" }],
				referenceNames: [
					{
						id: "r1",
						mode: "parts",
						firstName: "${estated.buyer2FirstName}",
						lastName: "${estated.buyer2LastName}",
					},
				],
			},
		});
		expect(result.code).toContain(
			'firstName: `${(estated?.buyer2FirstName) ?? ""}`',
		);
		expect(result.code).toContain(
			'lastName: `${(estated?.buyer2LastName) ?? ""}`',
		);
		expect(result.code).not.toContain("undefined");
	});

	it("chains optional access at every hop of a deep path, matching the real Estated TypeError bug report (estated.owner.name with owner undefined)", () => {
		const result = genAiNameMatch({
			aiNameMatchConfig: {
				namesToVerify: [{ id: "n1", mode: "full", fullName: "John Smith" }],
				referenceNames: [
					{ id: "r1", mode: "full", fullName: "${estated.owner.name}" },
				],
			},
		});
		// Every intermediate hop is guarded, not just the leaf value: if
		// `estated.owner` is undefined (Estated returned no data), this
		// evaluates to "" instead of throwing
		// "Cannot read properties of undefined (reading 'name')".
		expect(result.code).toContain(
			'referenceNames: [`${(estated?.owner?.name) ?? ""}`]',
		);
		expect(result.code).not.toContain("estated.owner.name");
	});

	it("guards array-index and bracket-notation segments with optional chaining in a deep path", () => {
		const result = genAiNameMatch({
			aiNameMatchConfig: {
				namesToVerify: [{ id: "n1", mode: "full", fullName: "John Smith" }],
				referenceNames: [
					{
						id: "r1",
						mode: "full",
						fullName: "${estated.results[0].my-field.name}",
					},
				],
			},
		});
		expect(result.code).toContain(
			'referenceNames: [`${(estated?.results?.[0]?.["my-field"]?.name) ?? ""}`]',
		);
	});

	it("includes minConfidence only when explicitly configured", () => {
		const withConfidence = genAiNameMatch({
			aiNameMatchConfig: {
				namesToVerify: [{ id: "n1", mode: "full", fullName: "John Smith" }],
				referenceNames: [{ id: "r1", mode: "full", fullName: "John Smith" }],
				minConfidence: 85,
			},
		});
		expect(withConfidence.code).toContain("minConfidence: 85");

		const withoutConfidence = genAiNameMatch();
		// The WorkflowEnv interface always declares the optional `minConfidence?:`
		// param; only the runtime call-site `minConfidence: <value>,` should be absent.
		expect(withoutConfidence.code).not.toContain("minConfidence: ");
	});

	it("still applies retries/timeout failure handling around the RPC call", () => {
		const result = genAiNameMatch({
			failureHandling: {
				onFailure: "retry",
				maxRetries: 2,
				retryCount: 0,
				cacheStrategy: "always-execute",
				timeout: 15000,
			},
		});
		expect(result.code).toContain("retries:");
		expect(result.code).toContain("limit: 2");
		expect(result.code).toContain('timeout: "15 seconds"');
		expect(result.code).toContain("this.env.PROXY_SVC.aiNameMatch(");
	});

	it("includes the aiNameMatch RPC signature in WorkflowEnv.PROXY_SVC", () => {
		const result = genAiNameMatch();
		expect(result.code).toContain("PROXY_SVC");
		expect(result.code).toContain("aiNameMatch:");
		expect(result.code).toContain("matchedName: string | null");
	});

	it("does NOT include PROXY_SVC.aiNameMatch when every API node uses the http call type", () => {
		const result = genApi({ url: "https://api.example.com/data" });
		expect(result.code).not.toContain("PROXY_SVC");
	});
});
