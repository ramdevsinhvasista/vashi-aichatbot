import { Mastra } from '@mastra/core/mastra';
import { InMemoryStore } from '@mastra/core/storage';
import 'dotenv/config';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import process from 'node:process';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { Agent } from '@mastra/core/agent';

const sarvam = createOpenAICompatible({
  name: "sarvam",
  baseURL: process.env.VITE_SARVAM_ENDPOINT ?? "",
  apiKey: process.env.VITE_SARVAM_API_KEY
});
const sarvamModel = sarvam.chatModel(process.env.VITE_SARVAM_MODEL ?? "");

const CutOffTimeInputSchema = z.object({
  cutOffTime: z.string()
});
const CutoffTimeOutputSchema = z.object({
  cutoffLine: z.string(),
  status: z.enum(["SAFE", "WARNING", "DANGER", "EXPIRED"])
});
const cutoffTimeTool = createTool({
  id: "cutoffs_time_statsu",
  description: "Fetches the customer configured cutOffTime from CustomerProfileService and computes whether the cutoff has passed, remaining/elapsed minutes, and alert severity (safe, warning, danger, expired).",
  inputSchema: CutOffTimeInputSchema,
  outputSchema: CutoffTimeOutputSchema,
  execute: async (inputData) => {
    const now = /* @__PURE__ */ new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const cutoffMins = parseCutoffToMinutes(inputData.cutOffTime);
    const minuteRemaining = cutoffMins - nowMins;
    let status = "SAFE";
    if (minuteRemaining < 0) {
      status = "EXPIRED";
    } else if (minuteRemaining < 10) {
      status = "DANGER";
    } else if (minuteRemaining <= 60) {
      status = "WARNING";
    } else {
      status = "SAFE";
    }
    let cutOffLine = "";
    if (status == "EXPIRED") {
      cutOffLine = `The ${inputData.cutOffTime} cut-off has passed. Advance orders are closed.`;
    } else if (status == "DANGER") {
      cutOffLine = `The ${inputData.cutOffTime} cut-off is near. Place order in priority if not.`;
    } else if (status == "WARNING") {
      cutOffLine = `The ${inputData.cutOffTime} cut-off will be in ${minuteRemaining} minutes.`;
    } else {
      cutOffLine = "";
    }
    return {
      cutoffLine: cutOffLine,
      status
    };
  }
});
function parseCutoffToMinutes(cutOffTime) {
  const match = cutOffTime.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!match) return 11 * 60;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const period = match[3].toLowerCase();
  if (period === "am") {
    if (hours === 12) hours = 0;
  } else if (hours !== 12) {
    hours += 12;
  }
  return hours * 60 + mins;
}

class ToolRegistry {
  tools = /* @__PURE__ */ new Map();
  register(key, tool, options) {
    if (this.tools.has(key)) {
      throw new Error(`[Tool Registry] Duplicate Key blocked : "${key}"`);
    }
    this.tools.set(key, {
      tool,
      domain: options.domain,
      allowedAgentIDs: options.allowedAgentIDs
    });
  }
  getToolsForAgent(agentID) {
    const granted = {};
    for (const [key, entry] of this.tools.entries()) {
      if (entry.allowedAgentIDs.includes("*") || entry.allowedAgentIDs.includes(agentID)) {
        granted[key] = entry.tool;
      }
    }
    return granted;
  }
  listCatalog() {
    return Array.from(this.tools.entries()).map(([key, entry]) => ({
      key,
      toolId: entry.tool.id,
      domain: entry.domain,
      allowedAgentIds: entry.allowedAgentIDs
    }));
  }
}
const toolRegistry = new ToolRegistry();

class AgentRegistry {
  agents = /* @__PURE__ */ new Map();
  register(spec) {
    if (this.agents.has(spec.id)) {
      throw new Error(`[AgentRegistry] Duplicate agent blocked: "${spec.id}"`);
    }
    const authorizedTools = toolRegistry.getToolsForAgent(spec.id);
    const agent = new Agent({
      id: spec.id,
      name: spec.name,
      instructions: spec.instruction,
      model: spec.model,
      tools: authorizedTools
    });
    this.agents.set(spec.id, { agent, description: spec.description });
    return agent;
  }
  get(agentID) {
    const record = this.agents.get(agentID);
    if (!record) {
      throw new Error(`[AgentRegistry] Unknown agent: "${agentID}"`);
    }
    return record.agent;
  }
  listAgents() {
    return Array.from(this.agents.entries()).map(([id, record]) => ({
      id,
      name: record.agent.name,
      desciption: record.description,
      boundTools: Object.keys(toolRegistry.getToolsForAgent(id))
    }));
  }
}
const agentRegistry = new AgentRegistry();

const BOOTSTRAP_AGENT_ID = "bootstrap-agent";
function registerBootstrapAgent() {
  toolRegistry.register("checkCutoffTool", cutoffTimeTool, {
    domain: "ORDERS",
    allowedAgentIDs: ["bootstrap-agent"]
  });
  agentRegistry.register({
    id: "bootstrap-agent",
    name: "BootstrapAgent",
    description: "Checks 11 AM order cut-offs and urgent indent exposure.",
    instruction: `You are VAShi, a sovereign ERP copilot for distributor 35502.
                    RULE 1: Never guess ERP figures, cut-off times, or order amounts.
                    RULE 2: Always invoke your attached tools first to fetch ground-truth facts before answering.`,
    model: sarvamModel
  });
}

var customerDetailsMap = {
	MonthlyProductDetails: [
		{
			productId: "RMA_40",
			productName: "SID'S CURD 500 ML",
			categoryType: "36101_CURD",
			quantity: 10,
			quantityAsStr: "10.000000",
			amount: 550,
			qtyInLtrs: 0,
			uomDescription: "qty",
			productUomDescription: "qty"
		},
		{
			productId: "RMA_41",
			productName: "SID'D PANNER 200 GMS",
			categoryType: "36101_CURD",
			quantity: 20,
			quantityAsStr: "20.000000",
			amount: 2800,
			qtyInLtrs: 0,
			uomDescription: "Kg",
			productUomDescription: "Kg"
		},
		{
			productId: "RMA_42",
			productName: "AMUL PANNER 200 GMS",
			categoryType: "36101_MILK",
			quantity: 30,
			quantityAsStr: "30.000000",
			amount: 2850,
			qtyInLtrs: 0,
			uomDescription: "qty",
			productUomDescription: "qty"
		},
		{
			productId: "RMA_43",
			productName: "HERITAGE CURD 5 KG ORDER BEFORE 11AM",
			categoryType: "36101_CURD",
			quantity: 40,
			quantityAsStr: "40.000000",
			amount: 16000,
			qtyInLtrs: 0,
			uomDescription: "qty",
			productUomDescription: "qty"
		},
		{
			productId: "RMA_44",
			productName: "HERITAGE CURD 10 KG ORDER BEFORE 11AM",
			categoryType: "36101_CURD",
			quantity: 50,
			quantityAsStr: "50.000000",
			amount: 42000,
			qtyInLtrs: 0,
			uomDescription: "qty",
			productUomDescription: "qty"
		}
	],
	ObBalanceAmount: "2000",
	OutletClassification: "",
	address: "RV-B_707",
	address1: "RV-B_707",
	address2: "",
	allowPhotoCaptureInAddRetailer: "N",
	appVersionName: "1.2.1",
	availableLimit: 2000,
	balance: "2000.00",
	bannersDataList: [
	],
	channel: null,
	city: "Hyderabad",
	comments: "",
	contactNo: 1111111111,
	cratesClosingBalance: "",
	creditBalance: "",
	creditLimit: 0,
	custGrpEnumType: "",
	customerCategory: "CUSTOMER",
	customerCategoryId: "",
	customerFacilityCode: 35502,
	customerLang: "78.3445509",
	customerLat: "17.4604315",
	customerName: "",
	customerProductDetails: [
		{
			productId: "RMA_40",
			productName: "SID'S CURD 500 ML",
			categoryType: "36101_CURD",
			custId: 35502,
			date: "02-12-2026",
			quantity: 10,
			quantityAsStr: "10.000000",
			amount: 550,
			mrp: 55,
			price: 55,
			crateQty: 2,
			qtyInPkts: 10,
			routeId: 1780344,
			routeCode: "36101_R11",
			shift: "AM",
			uomDescription: "qty",
			productUomDescription: "qty"
		},
		{
			productId: "RMA_41",
			productName: "SID'D PANNER 200 GMS",
			categoryType: "36101_CURD",
			custId: 35502,
			date: "02-12-2026",
			quantity: 20,
			quantityAsStr: "20.000000",
			amount: 2800,
			mrp: 140,
			price: 140,
			crateQty: 5,
			qtyInPkts: 20,
			routeId: 1780344,
			routeCode: "36101_R11",
			shift: "AM",
			uomDescription: "Kg",
			productUomDescription: "Kg"
		},
		{
			productId: "RMA_42",
			productName: "AMUL PANNER 200 GMS",
			categoryType: "36101_MILK",
			custId: 35502,
			date: "02-12-2026",
			quantity: 30,
			quantityAsStr: "30.000000",
			amount: 2850,
			mrp: 95,
			price: 95,
			crateQty: 2,
			qtyInPkts: 30,
			routeId: 1780344,
			routeCode: "36101_R11",
			shift: "AM",
			uomDescription: "qty",
			productUomDescription: "qty"
		},
		{
			productId: "RMA_43",
			productName: "HERITAGE CURD 5 KG ORDER BEFORE 11AM",
			categoryType: "36101_CURD",
			custId: 35502,
			date: "02-12-2026",
			quantity: 40,
			quantityAsStr: "40.000000",
			amount: 16000,
			mrp: 400,
			price: 400,
			crateQty: 1,
			qtyInPkts: 40,
			routeId: 1780344,
			routeCode: "36101_R11",
			shift: "AM",
			uomDescription: "qty",
			productUomDescription: "qty"
		},
		{
			productId: "RMA_44",
			productName: "HERITAGE CURD 10 KG ORDER BEFORE 11AM",
			categoryType: "36101_CURD",
			custId: 35502,
			date: "02-12-2026",
			quantity: 50,
			quantityAsStr: "50.000000",
			amount: 42000,
			mrp: 840,
			price: 840,
			crateQty: 1,
			qtyInPkts: 50,
			routeId: 1780344,
			routeCode: "36101_R11",
			shift: "AM",
			uomDescription: "qty",
			productUomDescription: "qty"
		}
	],
	customerProfileImageUrl: "",
	customerType: "CUSTOMER",
	dayAmount: 64200,
	dayQty: 150,
	dayQtyStr: "150.000000",
	deliveryCharges: 0,
	deliveryDateTime: "",
	disableFeatureDetails: [
		{
			EnableAutoUpdateAPK: "N",
			EnableIosApp: "Y",
			disableFeedbackReplyFeature: "Y",
			disableNoMilk: "N",
			disableOrders: "Y",
			disablePayNow: "Y",
			disableSubscriptionInCatalog: "Y",
			enableCreateCustSendSms: "Y",
			enableCustInviteSendSms: "Y",
			enableDeliverySendSms: "Y",
			enableFutureIndent: "Y",
			enableIndentSendSms: "N",
			enableInvoiceSendSms: "Y",
			enableNoMilkSendSms: "Y",
			enablePaymentSendSms: "Y",
			enableSendSms: "N",
			retainCustomerListFilters: "Y",
			sendUpiPaySms: 9989111273
		}
	],
	displayTrackDeliveries: "N",
	emailId: "",
	enableProfileImageForRetailer: "N",
	externalId: "",
	facilityId: 35502,
	facilityName: "Mr.Ram",
	forcePayBeforeIndent: "N",
	gisOutletId: "",
	gstNumber: "",
	isSuperStockistWithMultiUomConsolidation: "N",
	latestAppVersion: 13,
	latitude: "17.4604315",
	latlangIndicator: "Y",
	logoImageUrlS3: "https://s3.amazonaws.com/suprabhat-assets/Profile-logos/36101/IMG_20190301_124826.jpg",
	longitude: "78.3445509",
	mccTypeId: null,
	milkIndentsList: [
	],
	monthlyQty: 150,
	monthlyQtyAsStr: "150.000000",
	mothlyAmount: 64200,
	multiDropPoint: "N",
	neftAccNum: "",
	neftIfscCode: "",
	netPayable: 64200,
	outLetClassificationTypes: [
		{
			description: "A-class",
			enumId: "A-class"
		},
		{
			description: "B-class",
			enumId: "B-class"
		},
		{
			description: "C-class",
			enumId: "c-class"
		}
	],
	outStandingBalance: 0,
	outStandingBalanceDate: "",
	outletType: "",
	partyId: 35502,
	postalCode: "_NA_",
	productDetails: [
	],
	profileImageUrl: "",
	refType: null,
	referralFacilityId: "",
	referralName: "",
	routeId: 1780344,
	routeName: "ROUTE-9",
	salesOfficeId: "36101_SO_1",
	salesOfficeName: "sales office",
	securityDepositAmount: 12500,
	securityDepositCooler: 0,
	securityDepositCrates: 0,
	sequenceNum: 250,
	sequrityDepAmount: "",
	shipToParty: "",
	state: "",
	subscriptionDataList: [
		{
			CustomerId: 35502,
			CustomerName: "",
			count: "0.0",
			customerFacilityCode: 35502,
			date: "03-12-2026",
			dateFlag: "",
			facilityName: "RV-B_707",
			productDetails: [
			],
			routeId: 1780344,
			routeName: "ROUTE-9",
			routeProductList: [
			],
			subscriptionId: 35502,
			subscriptionTypeId: "AM",
			tripNum: null
		}
	],
	supplierContactNo: 9989111273,
	supplierLoginType: "N",
	supplierLogoUrl: null,
	supplierLogoUrlS3: "https://s3.amazonaws.com/suprabhat-assets/Profile-logos/36101/IMG_20190301_124826.jpg",
	supplierName: "Lakshmi Agency",
	supplierPartyId: 36101,
	supplyType: "PM",
	todayDueAmount: 0,
	totBalanceAmount: 2000,
	updateAppVersionCountReminder: 3,
	utilizedLimit: "-8",
	virtualAccountNumber: "",
	walkinCustomer: "N",
	walletCustomer: "N",
	cutOffTime: "11:59 pm"
};
var customerReplenishLevel = 0;
var deliveryInstructionTypes = [
];
var deliveryType = "";
var description = "";
var eligibleIndentProducts = [
];
var enableCustAckInProfile = "N";
var enableLtrsDisplay = "N";
var isCartCustomer = "N";
var isDistributor = "N";
var isFreshDairyUser = "N";
var isPrepaidCustomer = "N";
var isWalkinCustomer = "N";
var paymentCutoff = "";
var paymentCutoffMsg = "";
var paymentMode = "";
var platformCharges = 0;
var rtSubsDetailList = [
];
var targetDetailsMap = {
};
var walletDatesWiseCustomer = "";
var responseJson = {
	customerDetailsMap: customerDetailsMap,
	customerReplenishLevel: customerReplenishLevel,
	deliveryInstructionTypes: deliveryInstructionTypes,
	deliveryType: deliveryType,
	description: description,
	eligibleIndentProducts: eligibleIndentProducts,
	enableCustAckInProfile: enableCustAckInProfile,
	enableLtrsDisplay: enableLtrsDisplay,
	isCartCustomer: isCartCustomer,
	isDistributor: isDistributor,
	isFreshDairyUser: isFreshDairyUser,
	isPrepaidCustomer: isPrepaidCustomer,
	isWalkinCustomer: isWalkinCustomer,
	paymentCutoff: paymentCutoff,
	paymentCutoffMsg: paymentCutoffMsg,
	paymentMode: paymentMode,
	platformCharges: platformCharges,
	rtSubsDetailList: rtSubsDetailList,
	targetDetailsMap: targetDetailsMap,
	walletDatesWiseCustomer: walletDatesWiseCustomer
};

const SIMULATED_DELAY_MS = 3e3;
const API_URL = "/api/customer/profile";
function parse(raw) {
  const d = raw.customerDetailsMap;
  return {
    customerName: d.customerName || d.facilityName,
    customerId: d.customerFacilityCode,
    routeName: d.routeName,
    city: d.city,
    securityDepositAmount: d.securityDepositAmount,
    advanceBalance: d.availableLimit,
    outStandingBalance: d.outStandingBalance,
    outStandingBalanceDate: d.outStandingBalanceDate,
    dayQty: d.dayQty,
    dayAmount: d.dayAmount,
    monthlyQty: d.monthlyQty,
    monthlyAmount: d.mothlyAmount,
    customerProductDetails: d.customerProductDetails.map((p) => ({ ...p })),
    monthlyProductDetails: d.MonthlyProductDetails.map((p) => ({ ...p })),
    cutOffTime: d.cutOffTime ?? "11:00 am"
  };
}
async function fetchCustomerProfile() {
  await new Promise((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
  return parse(responseJson);
}

const CustomerProfileOutputSchema = z.object({
  customerID: z.number(),
  customerName: z.string(),
  routeName: z.string(),
  city: z.string(),
  cutOffTime: z.string()
});
const customerProfileTool = createTool({
  id: "customer_profile",
  description: "Fetches the distributor identity and configured order cut-off schedule (customerId, customerName, routeName, city, cutOffTime) from CustomerProfileService. Always call this when greeting the customer or verifying distributor identity.",
  inputSchema: z.object({}),
  outputSchema: CustomerProfileOutputSchema,
  execute: async () => {
    const profile = await fetchCustomerProfile();
    return {
      customerID: profile.customerId,
      customerName: profile.customerName,
      routeName: profile.routeName,
      city: profile.city,
      cutOffTime: profile.cutOffTime
    };
  }
});

const TimeAwarenessInputSchema = z.object({
  customerName: z.string(),
  isRepeatedSession: z.boolean()
});
const TimeAwarenessOutputSchema = z.object({
  salutationLine: z.string()
});
const timeAwarenessTool = createTool({
  id: "time_awareness",
  description: "Builds time-aware greeting line with Welcome Back check.",
  inputSchema: TimeAwarenessInputSchema,
  outputSchema: TimeAwarenessOutputSchema,
  execute: async (inputData) => {
    const currentHours = (/* @__PURE__ */ new Date()).getHours();
    let timeSalutation = "Good Morning";
    if (currentHours > 5 && currentHours < 12) {
      timeSalutation = "Good Morning";
    } else if (currentHours >= 12 && currentHours < 16) {
      timeSalutation = "Good Afternoon";
    } else if (currentHours >= 16 && currentHours < 22) {
      timeSalutation = "Good Evening";
    } else {
      timeSalutation = "Good Night";
    }
    const salutationLine = inputData.isRepeatedSession ? `${timeSalutation} ${inputData.customerName}, Welcome Back!` : `${timeSalutation} ${inputData.customerName}!`;
    return {
      salutationLine
    };
  }
});

const GREETING_AGENT_ID = "greeting-agent";
function registerGreetingAgent() {
  toolRegistry.register("customerProfileTool", customerProfileTool, {
    domain: "PROFILE",
    allowedAgentIDs: [GREETING_AGENT_ID]
  });
  toolRegistry.register("timeAwarenessTool", timeAwarenessTool, {
    domain: "SYSTEM",
    allowedAgentIDs: [GREETING_AGENT_ID]
  });
  toolRegistry.register("cutOffTimeTool", cutoffTimeTool, {
    domain: "ORDERS",
    allowedAgentIDs: [GREETING_AGENT_ID]
  });
  return agentRegistry.register({
    id: GREETING_AGENT_ID,
    name: "GreetingAgent",
    description: "Synthesizes startup greeting from CustomerProfile, TimeAwareness, and CutOffTime tools.",
    instruction: `You are GreetingAgent for VAShi.
Format the provided tool context into a crisp 2-line startup greeting:
Line 1: Exact salutationLine
Line 2: Exact cutoffLine along with emoji as per the status
Do not add extra commentary, poems, or altered numbers.`,
    model: sarvamModel
  });
}

registerBootstrapAgent();
registerGreetingAgent();
const mastra = new Mastra({
  storage: new InMemoryStore(),
  agents: {
    bootstrapAgent: agentRegistry.get(BOOTSTRAP_AGENT_ID),
    greetingAgent: agentRegistry.get(GREETING_AGENT_ID)
  }
});

export { mastra };
