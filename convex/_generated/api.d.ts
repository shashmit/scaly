/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as actions_rates from "../actions/rates.js";
import type * as ai from "../ai.js";
import type * as businesses from "../businesses.js";
import type * as connections from "../connections.js";
import type * as crons from "../crons.js";
import type * as customers from "../customers.js";
import type * as http from "../http.js";
import type * as invoices from "../invoices.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_chatConversations from "../lib/chatConversations.js";
import type * as lib_connectCode from "../lib/connectCode.js";
import type * as lib_invoiceNumber from "../lib/invoiceNumber.js";
import type * as lib_invoiceTemplate from "../lib/invoiceTemplate.js";
import type * as lib_svix from "../lib/svix.js";
import type * as migrations from "../migrations.js";
import type * as payments from "../payments.js";
import type * as rates from "../rates.js";
import type * as recurring from "../recurring.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "actions/rates": typeof actions_rates;
  ai: typeof ai;
  businesses: typeof businesses;
  connections: typeof connections;
  crons: typeof crons;
  customers: typeof customers;
  http: typeof http;
  invoices: typeof invoices;
  "lib/auth": typeof lib_auth;
  "lib/chatConversations": typeof lib_chatConversations;
  "lib/connectCode": typeof lib_connectCode;
  "lib/invoiceNumber": typeof lib_invoiceNumber;
  "lib/invoiceTemplate": typeof lib_invoiceTemplate;
  "lib/svix": typeof lib_svix;
  migrations: typeof migrations;
  payments: typeof payments;
  rates: typeof rates;
  recurring: typeof recurring;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
