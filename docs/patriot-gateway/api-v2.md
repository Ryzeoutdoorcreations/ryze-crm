<!-- Copied from the gateway's docs (docs.patriotssecure.com, same API as Tricera at api.tricerasecure.com) via David's 'Patriot API' Google Doc, 2026-12-07. Reference only. -->

# Patriot Payments API v2 (2.0.0)

Welcome to the[ Patriot Payments](https://patriotssecure.com/) gateway JSON API.

You can use our API endpoints to easily and securely charge and credit transactions.

To use the Patriot Payments API, you must have a merchant account and source key from the Patriot Payments gateway.

To create a source key in the gateway, navigate to Control Panel > Source Management > Create Key.

### **API Base URIs:**

  - Production API base URI:  
    https://api.patriotssecure.com/api/v2/
  - Sandbox API base URI:  
    https://api.sandbox.patriotssecure.com/api/v2/

Please use the User-Agent header to identify your software, so requests coming from your integration can be traced.

# Charges

## Charge

Creates a new authorization / charge. For credit cards, by default, the authorization will be captured into the current batch.

A charge can be from one of the following types of sources:

  - Credit Card: This requires passing fields with credit card data.
  - DAF Card: This requires passing fields with DAF card data.
  - Credit Card Magstripe: This requires passing magstripe data from a swiped credit card.
  - Check / ACH
  - Source: This includes charging based on a previous transaction, a stored payment method, a token, or a nonce.
  - Digital Wallet: An encrypted token containing payment data from a digital wallet provider.
  - Cash: Records a cash transaction. This requires passing source: cash.

For check transactions, this request requires the Check Charge permission on the source key. For CC transactions, if capture is false, it requires the Auth Only permission, otherwise, it requires the Charge permission. For cash transactions, this request requires the Cash Sale permission and the Cash payment method (payMethodCash) on the source key.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

One of Credit Card ChargeDAF Card ChargeCredit Card Magstripe ChargeCheck / ACH ChargeSource ChargeDigital Wallet ChargeCash Charge

|  |  |
| :-: | :-: |
| amountrequired | number [ 0.01 .. 20000000 ]Transaction amount in USD.If a mandatory surcharge is set by the ISO/MSP, the actual amount charged could be different than the amount submitted in this field. The revised amounts will be returned in the response.The[ /surcharge](https://docs.patriotssecure.com/api/v2#tag/surcharge) endpoints can be used to check the surcharge before processing. The surcharge will also be returned by the Hosted Tokenization library. |
| sourcerequired | string <= 26 characters (tkn|nonce|ref|pm)-[A-Za-z0-9]+The source to charge. This can be a token, nonce token or the reference number of a previous transaction.The appropriate prefix must be used:  - Reference number: ref-<br>  - Payment method ID: pm-<br>  - Token: tkn-<br>  - Nonce token: nonce-By default, a source charge sent without an expiration date will use the expiration date saved with the source. If an expiration date is sent, it will override the saved expiration date. Nonce tokens are not stored with an expiration date, so the expiration date must be sent in this request.AVS fields will be automatically populated when using a payment method source unless overridden in the request.Any extra payment method fields sent with a source (e.g. CVV or routing number) will be ignored. |
| amount_details | object (AmountDetails)Breakdown of the amount. These fields do not affect the actual transaction amount and are for reporting and Level 3 only. The gateway will not validate that these numbers are correct.Calculation Guidelines:  - tax is used for the current transaction. If tax is not supplied, it will be calculated from the tax_percent.<br>  - tax_percent is used for recharges / adjusting transactions in the Virtual Terminal. If tax_percent is not supplied, it will be calculated. |
| name | string <= 255 charactersName on payment method (credit card or check). |
| transaction_details | objectAdditional optional transaction details. |
| line_items | Array of objects (Item) non-emptyLine item details for Level 3 data.The data will not be checked for accuracy, e.g. if the totals add up correctly.To qualify for Level 3 VISA Transactions:A - The total transaction amount must be equal to the sum total of all items (unit cost × quantity – discount + tax).B - The tax amount of the transaction must be equal to the sum total of all item tax amounts.The following fields are required for Level 3 data:  - sku,<br>  - description,<br>  - cost,<br>  - quantity,<br>  - tax_rate or tax_amount, |
| billing_info | object (Address) |
| shipping_info | objectFor level 3, the country must be in ISO 3166-1 alpha-2 format (2 letter code) and the zip code format must match the country. |
| custom_fields | object (CustomFields) |
| ignore_duplicates | booleanDefault: falseDetermines whether to override any duplicate transactions detection. |
| customer | object |
| transaction_flags | object (TransactionFlags)These flags provide more details about the transaction. Although they are optional, is recommended they be sent, to ensure optimal approval rates. |
| avs_address | string <= 255 charactersBilling address for the card. |
| avs_zip | string <= 50 charactersBilling zip code for the card.While not required, this field should be populated for fraud prevention and to obtain the best rate for E-commerce credit card transactions. |
| expiry_month | integer [ 1 .. 12 ]Card expiration month. If using a card token, send any valid month. |
| expiry_year | integer [ 2020 .. 9999 ]Card expiration year. If using a card token, send any valid year. |
| cvv2 | string [ 3 .. 4 ] characters ^\\d+$Security code, otherwise known as CVC or CID. For Amex, this is the 4 digit code on the front of the card. For other card brands, this is the 3 digit code on the back.While not required, this field should be populated for fraud prevention. |
| 3d_secure | objectData for 3D-Secure (Verified by Visa, MasterCard SecureCode, Amex SafeKey, Discover ProtectBuy). These values come from a 3rd party 3D-Secure provider.Note: 3D-Secure is only applicable for e-Commerce merchants. Only 3D-Secure version 2 is supported. |
| sec_code | stringEnum: "PPD" "CCD" "TEL" "WEB"SEC code. This field can be used to override the default SEC code set on an ACH payment method. |
| capture | booleanDefault: trueWhether to capture the authorization into the current batch. |
| save_card | booleanDefault: falseIf set to true and the transaction has been approved, the system will issue a token for future use.This can only be used with a token or a nonce token. If this is used with a token and expiration info is supplied, the token expiration will be updated. |

### Responses

**200** The authorization was processed successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/charge

### **Request samples**

Content type

application/json

Example

Credit Card ChargeDAF Card ChargeCredit Card Magstripe ChargeCheck / ACH ChargeSource ChargeDigital Wallet ChargeCash Charge

Credit Card Charge

{

  - "amount": 0.01,
  - "amount_details": {
      
      - "tax": 20000000,
      - "tax_percent": 0,
      - "surcharge": 20000000,
      - "shipping": 20000000,
      - "tip": 20000000,
      - "discount": 20000000
  - },
  - "name": "string",
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string",
      - "invoice_number": "string",
      - "po_number": "string",
      - "order_number": "string"
  - },
  - "line_items": [
      
      - {}
  - ],
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "ignore_duplicates": false,
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string",
      - "customer_id": 1
  - },
  - "transaction_flags": {
      
      - "allow_partial_approval": false,
      - "is_recurring": false,
      - "is_installment": false,
      - "is_customer_initiated": false,
      - "cardholder_present": false,
      - "card_present": false,
      - "terminal": {}
  - },
  - "avs_address": "string",
  - "avs_zip": "string",
  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "cvv2": "stri",
  - "3d_secure": {
      
      - "eci": "00",
      - "cavv": "stringstringstringstringstri",
      - "ds_trans_id": "084f49cd-2a97-4b13-87a7-a1bd8267cb20",
      - "verification_id": "stringstringstringst"
  - },
  - "card": "stringstringst",
  - "capture": true,
  - "save_card": false

}

### **Response samples**

  - ****200****

Content type

application/json

Example

Credit Card ResponseCheck ResponseCash Response

Credit Card Response

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "auth_amount": 0,
  - "auth_code": "string",
  - "reference_number": 1,
  - "transaction": {
      
      - "id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "settled_date": "2019-08-24",
      - "amount_details": {},
      - "transaction_details": {},
      - "customer": {},
      - "status_details": {},
      - "billing_info": {},
      - "shipping_info": {},
      - "custom_fields": {},
      - "check_details": {},
      - "card_details": {}
  - },
  - "avs_result": "string",
  - "avs_result_code": "YYY",
  - "cvv2_result": "string",
  - "cvv2_result_code": "M",
  - "card_type": "Visa",
  - "last_4": "string",
  - "card_ref": "string"

}

## Terminal Charge

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| amountrequired | number [ 0.01 .. 20000000 ]Transaction amount in USD.If a mandatory surcharge is set by the ISO/MSP, the actual amount charged could be different than the amount submitted in this field. The revised amounts will be returned in the response.The[ /surcharge](https://docs.patriotssecure.com/api/v2#tag/surcharge) endpoints can be used to check the surcharge before processing. The surcharge will also be returned by the Hosted Tokenization library. |
| terminal_idrequired | string non-emptyThe serial number of the terminal. This must match a terminal that is boarded in the gateway. |
| amount_details | object (AmountDetails)Breakdown of the amount. These fields do not affect the actual transaction amount and are for reporting and Level 3 only. The gateway will not validate that these numbers are correct.Calculation Guidelines:  - tax is used for the current transaction. If tax is not supplied, it will be calculated from the tax_percent.<br>  - tax_percent is used for recharges / adjusting transactions in the Virtual Terminal. If tax_percent is not supplied, it will be calculated. |
| name | string <= 255 charactersName on payment method (credit card or check). |
| transaction_details | objectAdditional optional transaction details. |
| line_items | Array of objects (Item) non-emptyLine item details for Level 3 data.The data will not be checked for accuracy, e.g. if the totals add up correctly.To qualify for Level 3 VISA Transactions:A - The total transaction amount must be equal to the sum total of all items (unit cost × quantity – discount + tax).B - The tax amount of the transaction must be equal to the sum total of all item tax amounts.The following fields are required for Level 3 data:  - sku,<br>  - description,<br>  - cost,<br>  - quantity,<br>  - tax_rate or tax_amount, |
| billing_info | object (Address) |
| shipping_info | objectFor level 3, the country must be in ISO 3166-1 alpha-2 format (2 letter code) and the zip code format must match the country. |
| custom_fields | object (CustomFields) |
| ignore_duplicates | booleanDefault: falseDetermines whether to override any duplicate transactions detection. |
| customer | object |
| source | string <= 26 characters (tkn|ref|pm)-[A-Za-z0-9]+The source to charge. This can be a token, a payment method or the reference number of a previous transaction. If this field is not sent, the terminal will prompt for a card.The appropriate prefix must be used:  - Reference number: ref-<br>  - Payment method ID: pm-<br>  - Token: tkn-By default, a source charge sent without an expiration date will use the expiration date saved with the source. If an expiration date is sent, it will override the saved expiration date.AVS fields will be automatically populated when using a payment method source unless overridden in the request. |
| save_card | booleanDefault: falseIf set to true and the transaction has been approved, the system will issue a token for future use. |

### Responses

**200** The transaction was processed successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/terminal-charge

### **Request samples**

Content type

application/json

{

  - "amount": 0.01,
  - "amount_details": {
      
      - "tax": 20000000,
      - "tax_percent": 0,
      - "surcharge": 20000000,
      - "shipping": 20000000,
      - "tip": 20000000,
      - "discount": 20000000
  - },
  - "name": "string",
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string",
      - "invoice_number": "string",
      - "po_number": "string",
      - "order_number": "string"
  - },
  - "line_items": [
      
      - {}
  - ],
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "ignore_duplicates": false,
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string",
      - "customer_id": 1
  - },
  - "terminal_id": "string",
  - "source": "string",
  - "save_card": false

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "auth_amount": 0,
  - "auth_code": "string",
  - "reference_number": 1,
  - "transaction": {
      
      - "id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "settled_date": "2019-08-24",
      - "amount_details": {},
      - "transaction_details": {},
      - "customer": {},
      - "status_details": {},
      - "billing_info": {},
      - "shipping_info": {},
      - "custom_fields": {},
      - "check_details": {},
      - "card_details": {}
  - },
  - "avs_result": "string",
  - "avs_result_code": "YYY",
  - "cvv2_result": "string",
  - "cvv2_result_code": "M",
  - "card_type": "Visa",
  - "last_4": "string",
  - "card_ref": "string"

}

## Capture

Capture an authorization into the current batch. If the authorization is already captured, this will still return a successful response.

Only applicable to credit card authorizations.

Not supported for terminal transactions.

This request requires the Capture permission on the source key.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number of the authorization to capture. |

### Responses

**200** The authorization was captured successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/capture

### **Request samples**

Content type

application/json

{

  - "reference_number": 1

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "auth_amount": 0,
  - "auth_code": "string"

}

## Adjust

Adjust the amount or details of a previous unsettled transaction.

This endpoint requires that the source key have a pin.

The amount of ACH and Terminal transactions cannot be adjusted, and will return an error if a different amount is sent.

If the original transaction had amount details and this request changes the amount, the amount_details must be resent. If only details are being adjusted and not the amount, the amount field can be omitted.

This request requires the Adjust permission on the source key.

TSYS only supports adjusts on transactions using US or Canadian cards. International cards must use refunds after the transaction has settled.

Adjusting a transaction to a higher amount is only permitted by the card brands in specific scenarios. It is the the responsibility of the merchant to enforce this.

A transaction can only be adjusted once.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number of the transaction to adjust. |
| amount | number [ 0.01 .. 20000000 ]Amount to adjust the original transaction to. |
| customer | object (BaseTransactionCustomer) |
| transaction_details | objectAdditional optional transaction details. |
| amount_details | object (AmountDetails)Breakdown of the amount. These fields do not affect the actual transaction amount and are for reporting and Level 3 only. The gateway will not validate that these numbers are correct.Calculation Guidelines:  - tax is used for the current transaction. If tax is not supplied, it will be calculated from the tax_percent.<br>  - tax_percent is used for recharges / adjusting transactions in the Virtual Terminal. If tax_percent is not supplied, it will be calculated. |
| billing_info | object (Address) |
| shipping_info | object (Address) |
| custom_fields | object (CustomFields) |
| line_items | Array of objects (Item) non-emptyLine item details for Level 3 data.The data will not be checked for accuracy, e.g. if the totals add up correctly.To qualify for Level 3, the line item amounts must match the transaction amounts.The new data will replace the old data. |

### Responses

**200** The authorization was adjusted successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/adjust

### **Request samples**

Content type

application/json

{

  - "reference_number": 1,
  - "amount": 0.01,
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string"
  - },
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string",
      - "invoice_number": "string",
      - "po_number": "string",
      - "order_number": "string"
  - },
  - "amount_details": {
      
      - "tax": 20000000,
      - "tax_percent": 0,
      - "surcharge": 20000000,
      - "shipping": 20000000,
      - "tip": 20000000,
      - "discount": 20000000
  - },
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "line_items": [
      
      - {}
  - ]

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "auth_amount": 0,
  - "auth_code": "string"

}

## Adjust and capture

Adjust the amount or details of a previous unsettled transaction, and captures it into the batch.

This endpoint requires that the source key have a pin.

This endpoint only applies to credit card transactions, and will return an error for ACH transactions.

If the original transaction had amount details and this request changes the amount, the amount_details must be resent. If only details are being adjusted and not the amount, the amount field can be omitted.

This request requires the Capture permission on the source key. If the amount is adjusted, the request will require Adjust permission as well.

TSYS only supports adjusts on transactions using US or Canadian cards. International cards must use refunds.

Adjusting a transaction should only be done in a compliant manner and is the responsibility of the merchant.

A transaction can only be adjusted once.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number of the transaction to adjust. |
| amount | number [ 0.01 .. 20000000 ]Amount to adjust the original transaction to. |
| customer | object (BaseTransactionCustomer) |
| transaction_details | objectAdditional optional transaction details. |
| amount_details | object (AmountDetails)Breakdown of the amount. These fields do not affect the actual transaction amount and are for reporting and Level 3 only. The gateway will not validate that these numbers are correct.Calculation Guidelines:  - tax is used for the current transaction. If tax is not supplied, it will be calculated from the tax_percent.<br>  - tax_percent is used for recharges / adjusting transactions in the Virtual Terminal. If tax_percent is not supplied, it will be calculated. |
| billing_info | object (Address) |
| shipping_info | object (Address) |
| custom_fields | object (CustomFields) |
| line_items | Array of objects (Item) non-emptyLine item details for Level 3 data.The data will not be checked for accuracy, e.g. if the totals add up correctly.To qualify for Level 3, the line item amounts must match the transaction amounts.The new data will replace the old data. |

### Responses

**200** The authorization was adjusted and captured successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/adjust-capture

### **Request samples**

Content type

application/json

{

  - "reference_number": 1,
  - "amount": 0.01,
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string"
  - },
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string",
      - "invoice_number": "string",
      - "po_number": "string",
      - "order_number": "string"
  - },
  - "amount_details": {
      
      - "tax": 20000000,
      - "tax_percent": 0,
      - "surcharge": 20000000,
      - "shipping": 20000000,
      - "tip": 20000000,
      - "discount": 20000000
  - },
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "line_items": [
      
      - {}
  - ]

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "auth_amount": 0,
  - "auth_code": "string"

}

## Queue

Removes the authorization from the current open batch and places it into the queue. If the authorization is already queued, this will still return a successful response.

Only applicable to credit card authorizations. This is not supported for terminal transactions.

This request requires the Capture permission on the source key.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number of the authorization to queue. |

### Responses

**204** The authorization was queued successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** The source key does not have permissions for this endpoint. This endpoint required the Capture permission to be set on the source key

**404** The authorization was not found.

**415** 'Content-Type' must be 'application/json'.

**422** The request could not be processed, possibly for one of the following reasons:

  - The transaction was not a CC transaction or was not an authorization.
  - The authorization was already settled.
  - The authorization was not approved.

post/transactions/queue

### **Request samples**

Content type

application/json

{

  - "reference_number": 1

}

## Unblock

Unblocks a transaction that the AVS or CVV fraud module blocked, so it settles with its batch. Blocked transactions that are not unblocked before the batch closes are voided.

This request requires the Charge permission on the source key for a charge, or the Auth Only permission for an authorization.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number of the blocked transaction to unblock. |

### Responses

**204** The transaction was unblocked successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** The source key does not have permissions for this endpoint. This endpoint requires the Charge permission to be set on the source key for a charge, or the Auth Only permission for an authorization.

**404** The transaction was not found.

**415** 'Content-Type' must be 'application/json'.

**422** The request could not be processed, possibly for one of the following reasons:

  - The transaction is not blocked, or was already voided or settled.
  - The transaction was not blocked by the AVS or CVV fraud module.

post/transactions/unblock

### **Request samples**

Content type

application/json

{

  - "reference_number": 1

}

## Verification

Verifies that a card number, and optionally AVS and/or CVV2 data, is valid.

Only applicable to credit card authorizations. This transaction will not be saved in the gateway.

This request requires the Auth Only permission on the source key.

For Amex cards, if a CVV2 is sent and an Amex processor is available, it will be used, regardless of processor logic. If the only CC processor is a Fiserv (FirstData) platform, the CVV2 might be left out of the verification request sent to the processor, since their platforms do not support CVV2 in all situations.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

One of Credit Card Verification RequestDAF Verification RequestMagstripe Verification RequestTerminal Verification RequestSource Verification Request

|  |  |
| :-: | :-: |
| cardrequired | string [ 14 .. 16 ] characters ^\\d+$Card number |
| expiry_monthrequired | integer [ 1 .. 12 ]Card expiration month. If using a card token, send any valid month. |
| expiry_yearrequired | integer [ 2020 .. 9999 ]Card expiration year. If using a card token, send any valid year. |
| avs_address | string <= 255 charactersBilling address for the card. |
| avs_zip | string <= 50 charactersBilling zip code for the card.While not required, this field should be populated for fraud prevention and to obtain the best rate for E-commerce credit card transactions. |
| name | string <= 255 charactersName on card |
| transaction_details | object (BaseTransactionDetails)Additional optional transaction details. |
| save_card | booleanDefault: falseIf set to true and the transaction has been approved, the system will issue a token for future use. |
| transaction_flags | object (TransactionFlags)These flags provide more details about the transaction. Although they are optional, is recommended they be sent, to ensure optimal approval rates. |
| cvv2 | string [ 3 .. 4 ] characters ^\\d+$Security code, otherwise known as CVC or CID. For Amex, this is the 4 digit code on the front of the card. For other card brands, this is the 3 digit code on the back.While not required, this field should be populated for fraud prevention. |
| 3d_secure | objectData for 3D-Secure (Verified by Visa, MasterCard SecureCode, Amex SafeKey, Discover ProtectBuy). These values come from a 3rd party 3D-Secure provider.Note: 3D-Secure is only applicable for e-Commerce merchants. Only 3D-Secure version 2 is supported. |

### Responses

**200** The verification request was processed successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/verify

### **Request samples**

Content type

application/json

Example

Credit Card Verification RequestDAF Verification RequestMagstripe Verification RequestTerminal Verification RequestSource Verification Request

Credit Card Verification Request

{

  - "avs_address": "string",
  - "avs_zip": "string",
  - "name": "string",
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string"
  - },
  - "save_card": false,
  - "transaction_flags": {
      
      - "allow_partial_approval": false,
      - "is_recurring": false,
      - "is_installment": false,
      - "is_customer_initiated": false,
      - "cardholder_present": false,
      - "card_present": false,
      - "terminal": {}
  - },
  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "cvv2": "stri",
  - "3d_secure": {
      
      - "eci": "00",
      - "cavv": "stringstringstringstringstri",
      - "ds_trans_id": "084f49cd-2a97-4b13-87a7-a1bd8267cb20",
      - "verification_id": "stringstringstringst"
  - },
  - "card": "stringstringst"

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "avs_result": "string",
  - "avs_result_code": "YYY",
  - "cvv2_result": "string",
  - "cvv2_result_code": "M",
  - "card_type": "string",
  - "last_4": "string",
  - "card_ref": "string",
  - "transaction": {
      
      - "id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "settled_date": "2019-08-24",
      - "amount_details": {},
      - "transaction_details": {},
      - "customer": {},
      - "status_details": {},
      - "billing_info": {},
      - "shipping_info": {},
      - "custom_fields": {},
      - "card_details": {}
  - }

}

# Credit

## Refund

Refund a previously settled charge. An error will be returned if the original transaction has not yet settled.

This request requires the Refund permission on the source key for CC transactions, and Check Refund for checks. To refund a cash transaction it requires the Cash Refund permission and the Cash payment method (payMethodCash) on the source key.

ACH transactions can only be refunded after 5 business days have passed since the transaction was processed.

Cash transactions can be refunded immediately — the cash transaction status stays Approved rather than Settled.

Terminals with connected refunds will behave as matched refunds.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number of the transaction to refund. |
| terminal_id | stringThe serial number of the terminal. This must match a terminal that is boarded in the gateway.By default the refund transaction will process on the terminal that the original transaction was processed on. To specify a different terminal, this field can be set. |
| amount | number [ 0.01 .. 20000000 ]Amount of original transaction to refund. Omit this field to refund the full amount. |
| cvv2 | string [ 3 .. 4 ] characters ^\\d+$Security code, otherwise known as CVC or CID. For Amex, this is the 4 digit code on the front of the card. For other card brands, this is the 3 digit code on the back.While not required, this field should be populated for fraud prevention. |
| customer | object (BaseTransactionCustomer) |
| transaction_details | object (BaseTransactionDetails)Additional optional transaction details. |
| transaction_flags | object (TransactionFlags)These flags provide more details about the transaction. Although they are optional, is recommended they be sent, to ensure optimal approval rates. |
| custom_fields | object (CustomFields) |

### Responses

**200** The refund was processed successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/refund

### **Request samples**

Content type

application/json

{

  - "reference_number": 1,
  - "terminal_id": "string",
  - "amount": 0.01,
  - "cvv2": "stri",
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string"
  - },
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string"
  - },
  - "transaction_flags": {
      
      - "allow_partial_approval": false,
      - "is_recurring": false,
      - "is_installment": false,
      - "is_customer_initiated": false,
      - "cardholder_present": false,
      - "card_present": false,
      - "terminal": {}
  - },
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - }

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "reference_number": 1

}

## Credit

Credit money back to a payment method.

A credit can be to one of 3 different types of sources:

  - Credit Card: This requires passing fields with credit card data.
  - Credit Card Magstripe: This requires passing magstripe data from a swiped credit card.
  - Check
  - Source: This includes crediting based on a previous transaction, a stored payment method, or a token.

This feature must be enabled by the ISO/MSP. It requires the Refund permission on the source key for CC transactions, and Check Refund for checks.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

One of Credit with Credit Card NumberCredit with MagstripeCheck / ACH CreditSource Credit

|  |  |
| :-: | :-: |
| cardrequired | string [ 14 .. 16 ] characters ^\\d+$Card number |
| expiry_monthrequired | integer [ 1 .. 12 ]Card expiration month. If using a card token, send any valid month. |
| expiry_yearrequired | integer [ 2020 .. 9999 ]Card expiration year. If using a card token, send any valid year. |
| amountrequired | number [ 0.01 .. 20000000 ]Amount to credit. |
| avs_address | string <= 255 charactersBilling address for the card. |
| avs_zip | string <= 50 charactersBilling zip code for the card.While not required, this field should be populated for fraud prevention and to obtain the best rate for E-commerce credit card transactions. |
| cvv2 | string [ 3 .. 4 ] characters ^\\d+$Security code, otherwise known as CVC or CID. For Amex, this is the 4 digit code on the front of the card. For other card brands, this is the 3 digit code on the back.While not required, this field should be populated for fraud prevention. |
| name | string <= 255 charactersName on card |
| customer | object |
| transaction_details | objectAdditional optional transaction details. |
| transaction_flags | object (TransactionFlags)These flags provide more details about the transaction. Although they are optional, is recommended they be sent, to ensure optimal approval rates. |
| custom_fields | object (CustomFields) |

### Responses

**200** The credit was processed successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/credit

### **Request samples**

Content type

application/json

Example

Credit with Credit Card NumberCredit with MagstripeCheck / ACH CreditSource Credit

Credit with Credit Card Number

{

  - "avs_address": "string",
  - "avs_zip": "string",
  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "cvv2": "stri",
  - "name": "string",
  - "card": "stringstringst",
  - "amount": 0.01,
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string",
      - "customer_id": 1
  - },
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string",
      - "invoice_number": "string",
      - "po_number": "string",
      - "order_number": "string"
  - },
  - "transaction_flags": {
      
      - "allow_partial_approval": false,
      - "is_recurring": false,
      - "is_installment": false,
      - "is_customer_initiated": false,
      - "cardholder_present": false,
      - "card_present": false,
      - "terminal": {}
  - },
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - }

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "reference_number": 1

}

## Terminal Credit

Credit money back to a payment method.

This feature must be enabled by the ISO/MSP. It requires the Refund permission on the source key for CC transactions, and Check Refund for checks.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| terminal_idrequired | stringThe serial number of the terminal. This must match a terminal that is boarded in the gateway. |
| amountrequired | number [ 0.01 .. 20000000 ]Amount to credit. |
| source | string <= 26 characters (tkn|ref|pm)-[A-Za-z0-9]+The source to credit. This can be a token, a payment method, or the reference number of a previous transaction. If a reference number is sent, it will only be used to retrieve the account number, but the original transaction will not be affected.If this field is not sent, the terminal will prompt for a card.The appropriate prefix must be used:  - Reference number: ref-<br>  - Payment method ID: pm-<br>  - Token: tkn-By default, a source credit sent without an expiration date will use the expiration date saved with the source. If an expiration date is sent, it will override the saved expiration date.AVS fields will be automatically populated when using a payment method source unless overridden in the request.By default, a source credit sent without an expiration date will use the expiration date saved with the source. If an expiration date is sent, it will override the saved expiration date.Any extra payment method fields sent with a source (e.g. CVV or routing number) will be ignored. |
| customer | object |
| transaction_details | objectAdditional optional transaction details. |
| custom_fields | object (CustomFields) |

### Responses

**200** The credit was processed successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/terminal-credit

### **Request samples**

Content type

application/json

{

  - "terminal_id": "string",
  - "amount": 0.01,
  - "source": "string",
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string",
      - "customer_id": 1
  - },
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string",
      - "invoice_number": "string",
      - "po_number": "string",
      - "order_number": "string"
  - },
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - }

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "reference_number": 1

}

## Void

Void a previously unsettled charge. An error will be returned if the original transaction has already been settled.

This request requires the Void permission on the source key for CC transactions, and Check Void for checks.

ACH transactions can only be voided until 1am Eastern Time.

FirstData terminal transactions are host capture and can only be voided within 25 minutes of the transaction.

TSYS only supports voids on transactions using US or Canadian cards. International cards must use refunds.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number of the transaction to void. |
| customer | object (BaseTransactionCustomer) |
| transaction_details | object (BaseTransactionDetails)Additional optional transaction details. |

### Responses

**200** The void was processed successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/void

### **Request samples**

Content type

application/json

{

  - "reference_number": 1,
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string"
  - },
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string"
  - }

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string"

}

## Reverse

This is a convenience method to completely or partially reverse a previous transaction, regardless of the state which it's currently in. It combines the functionality of the /transactions/adjust, /transactions/void, and /transactions/refund endpoints.

  - If no amount is sent:
      
      - If the transaction is unsettled, it will be voided.
      - If the transaction is settled, it will be completely refunded.
  - If an amount is sent:
      
      - If the transaction is unsettled, it will be adjusted by reducing it by the amount passed (amount is the amount to reduce it by, not the new amount). If the amount is the full amount of the authorization, it will be voided.
      - If the transaction is settled, it will be refunded for the amount sent.

ACH transactions can only be voided until 1am Eastern Time the night after the transaction was processed, and can only be refunded after 5 business days have passed since the transaction was processed.

First Data terminal transactions can only be voided within 25 minutes of the transaction. After that point it will be run as a refund/credit regardless if the transaction is settled.

Terminal transactions cannot be adjusted, and will always run as a refund if a different amount is sent regardless if the transaction is settled.

ACH transactions cannot be adjusted, and will return an error if a different amount is sent and they are unsettled.

This endpoint requires that the source key have a pin, and requires the following permissions on the source key:

  - For CC transactions: Charge, Void, and Refund.
  - For checks: Check Void and Check Refund.

TSYS only supports voids/adjusts on transactions using US or Canadian cards. International cards must use refunds.

Terminal full reversals that are processed on a different terminal (by specifying terminal_id) will be processed as a refund, instead of an void.

Terminals with connected refunds will behave as matched refunds.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number of the transaction to reverse. |
| terminal_id | stringThe serial number of the terminal. This must match a terminal that is boarded in the gateway.By default the reversal transaction will process on the terminal that the original transaction was processed on. To specify a different terminal, this field can be set.If a different terminal is set, a void will run as a refund. |
| amount | number [ 0.01 .. 20000000 ]Amount of original transaction to reverse. |
| customer | object (BaseTransactionCustomer) |
| transaction_details | object (BaseTransactionDetails)Additional optional transaction details. |

### Responses

**200** The authorization was reversed successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/transactions/reversal

### **Request samples**

Content type

application/json

{

  - "reference_number": 1,
  - "terminal_id": "string",
  - "amount": 0.01,
  - "customer": {
      
      - "send_receipt": false,
      - "email": "string",
      - "fax": "string",
      - "identifier": "string"
  - },
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "client_ip": "string",
      - "signature": "string"
  - }

}

### **Response samples**

  - ****200****

Content type

application/json

Example

Response for VoidResponse for RefundResponse for Adjust

Response for Void

{

  - "version": "string",
  - "status": "Approved",
  - "status_code": "A",
  - "error_message": "string",
  - "error_code": "string",
  - "error_details": "string",
  - "type": "Void"

}

# Surcharge

## Get the surcharge settings for a specific payment source

**Note**: The Compliant Surcharge model is currently only available for merchants boarded on TSYS.

Returns the surcharge that will be automatically applied when processing a transaction using the specified payment source (e.g. a card number).

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| source_typerequired | stringEnum: "card" "tkn" "pm" "ref"  - card: Card number<br>  - tkn: Token<br>  - pm: Payment method ID<br>  - ref: Reference number |
| sourcerequired | string <= 16 characters [A-Za-z0-9]+The source to return the surcharge details for. This can be a card, a token, a payment method ID or the reference number of a previous transaction.For a source type of card, this does not need to be a full card number. However, the more digits that are sent, the more likely a match will be found. |

### Responses

**200** The surcharge details were returned successfully.

**400** The request was invalid.

**401** Credentials are missing or invalid.

**404** Surcharge details were not found.

post/surcharge

### **Request samples**

Content type

application/json

{

  - "source_type": "card",
  - "source": "string"

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "surcharge": {
      
      - "type": "percent",
      - "value": 0
  - },
  - "bin_type": "C",
  - "payment_type": "card"

}

## Get the surcharge settings

Authorizations:

*BasicAuthentication*

### Responses

**200** The surcharge details were returned successfully.

**400** The request was invalid.

**401** Credentials are missing or invalid.

**404** Surcharge details were not found.

get/surcharge

### **Response samples**

  - ****200****

Content type

application/json

{

  - "card": {
      
      - "type": "percent",
      - "value": 0
  - },
  - "check": {
      
      - "type": "percent",
      - "value": 0
  - }

}

# Batches

## Get all batches

Returns a paginated list of all batches.

Authorizations:

*BasicAuthentication*

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| status | stringEnum: "open" "closed"The status of the batch. |
| date_from | integer or stringThe earliest date to search. This will be rounded down to the beginning of the day in UTC. |
| date_to | integer or stringThe latest date to search. This will be rounded up to the end of the day in UTC. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |

### Responses

**200** The batches were retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

get/batches

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 1,
      - "opened_at": null,
      - "auto_close_date": null,
      - "closed_at": null,
      - "platform": "north",
      - "charges_sum": 0.01,
      - "charges_count": 1,
      - "credits_sum": 0.01,
      - "credits_count": 1,
      - "transactions_count": 1
  - }

]

## Get a single batch

Get a single batch by batch ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The batch ID. |

### Responses

**200** The batch was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The batch was not found.

get/batches/{id}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 1,
  - "opened_at": null,
  - "auto_close_date": null,
  - "closed_at": null,
  - "platform": "north",
  - "charges_sum": 0.01,
  - "charges_count": 1,
  - "credits_sum": 0.01,
  - "credits_count": 1,
  - "transactions_count": 1

}

## Get transactions for a batch

Get the transactions in the specified batch.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The batch ID. |

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| status | Array of stringsItems Enum: "captured" "pending" "reserve" "originated" "returned" "cancelled" "queued" "declined" "error" "settled" "voided" "approved" "blocked" "expired"The transaction status(es) to filter by. Multiple values can be sent, separated by commas. |
| payment_type | Array of stringsItems Enum: "credit_card" "check" "cash"The transaction payment type(s) to filter by. Multiple values can be sent, separated by commas. |
| settled_date | string <date>The settled date in UTC to filter for. This will exclude transactions processed more than 30 days before the specified settlement date, regardless of the date_from query parameter. |
| date_field | stringDefault: "created_at"Enum: "settled_at" "created_at"The date event to filter by. This field only has an effect when combined with date_from and date_to filters |
| date_from | integer or stringThe earliest date to search. This will be rounded down to the beginning of the day in UTC. |
| date_to | integer or stringThe latest date to search. This will be rounded up to the end of the day in UTC. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |

### Responses

**200** The transactions were retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The batch was not found.

get/batches/{id}/transactions

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "settled_date": "2019-08-24",
      - "amount_details": {},
      - "transaction_details": {},
      - "customer": {},
      - "status_details": {},
      - "billing_info": {},
      - "shipping_info": {},
      - "custom_fields": {},
      - "card_details": {}
  - }

]

# Transactions

## Get multiple transactions

Returns an array of transactions

Authorizations:

*BasicAuthentication*

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| status | Array of stringsItems Enum: "captured" "pending" "reserve" "originated" "returned" "cancelled" "queued" "declined" "error" "settled" "voided" "approved" "blocked" "expired"The transaction status(es) to filter by. Multiple values can be sent, separated by commas. |
| payment_type | Array of stringsItems Enum: "credit_card" "check" "cash"The transaction payment type(s) to filter by. Multiple values can be sent, separated by commas. |
| settled_date | string <date>The settled date in UTC to filter for. This will exclude transactions processed more than 30 days before the specified settlement date, regardless of the date_from query parameter. |
| date_field | stringDefault: "created_at"Enum: "settled_at" "created_at"The date event to filter by. This field only has an effect when combined with date_from and date_to filters |
| date_from | integer or stringThe earliest date to search. This will be rounded down to the beginning of the day in UTC. |
| date_to | integer or stringThe latest date to search. This will be rounded up to the end of the day in UTC. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |
| key | stringThe transaction key to filter by. |

### Responses

**200** The transactions were returned successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

get/transactions

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "settled_date": "2019-08-24",
      - "amount_details": {},
      - "transaction_details": {},
      - "customer": {},
      - "status_details": {},
      - "billing_info": {},
      - "shipping_info": {},
      - "custom_fields": {},
      - "card_details": {}
  - }

]

## Get a single transaction

Returns a single transaction by reference number

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The transaction ID. |

### Responses

**200** The transaction was returned successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The transaction was not found.

get/transactions/{id}

### **Response samples**

  - ****200****

Content type

application/json

Example

Credit Card TransactionCheck Transaction

Credit Card Transaction

{

  - "id": 1,
  - "created_at": "2019-08-24T14:15:22Z",
  - "settled_date": "2019-08-24",
  - "amount_details": {
      
      - "amount": 0.01,
      - "tax": 0,
      - "tax_percent": 0,
      - "surcharge": 0,
      - "shipping": 0,
      - "tip": 0,
      - "discount": 0,
      - "subtotal": 0,
      - "original_requested_amount": 0.01,
      - "original_authorized_amount": 0.01
  - },
  - "transaction_details": {
      
      - "description": "string",
      - "clerk": "string",
      - "terminal": "string",
      - "key": "string",
      - "client_ip": "string",
      - "signature": "string",
      - "invoice_number": "string",
      - "po_number": "string",
      - "order_number": "string",
      - "batch_id": 1,
      - "source": "string",
      - "terminal_name": "string",
      - "terminal_id": "string",
      - "username": "string",
      - "type": "charge",
      - "reference_number": 1,
      - "schedule_id": 0
  - },
  - "customer": {
      
      - "identifier": "string",
      - "email": "string",
      - "fax": "string",
      - "customer_id": 1
  - },
  - "status_details": {
      
      - "error_code": "string",
      - "error_message": "string",
      - "status": "captured"
  - },
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "card_details": {
      
      - "name": "string",
      - "last4": "stri",
      - "expiry_month": 1,
      - "expiry_year": 2020,
      - "card_type": "Visa",
      - "avs_street": "string",
      - "avs_zip": "string",
      - "auth_code": "string",
      - "bin": "string",
      - "bin_details": {},
      - "avs_result": "string",
      - "avs_result_code": "YYY",
      - "cvv_result": "string",
      - "cvv_result_code": "M",
      - "cavv_result": "string",
      - "cavv_result_code": "string"
  - }

}

# Saved cards

## Save a card number

Save a card number for future use. A token will be returned, which can be used later in place of a card number.

This will not verify that the card is valid. It is recommended to instead use a[ Verification request](https://docs.patriotssecure.com/api/v2#tag/processing-charges/paths/~1transactions~1verify/post), and set the save_card property to true. This will run a Verification transaction to verify that the card is valid, and return a token in the response.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

One of Create Saved Card From Card NumberCreate Saved Card From Source

|  |  |
| :-: | :-: |
| cardrequired | string [ 14 .. 16 ] characters ^\\d+$Card number |
| expiry_monthrequired | integer [ 1 .. 12 ]Card expiration month |
| expiry_yearrequired | integer [ 2020 .. 9999 ]Card expiration year |

### Responses

**200** The card was saved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/saved-cards

### **Request samples**

Content type

application/json

Example

Create Saved Card From Card NumberCreate Saved Card From Source

Create Saved Card From Card Number

{

  - "card": "stringstringst",
  - "expiry_month": 1,
  - "expiry_year": 2020

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "cardRef": "stringstringstri"

}

## Update a saved card

Updates a saved card's expiration by Card Ref

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| cardRefrequired | string >= 1The card ref. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| expiry_month | integer [ 1 .. 12 ]Card expiration month |
| expiry_year | integer [ 2020 .. 9999 ]Card expiration year |

### Responses

**200** The saved card was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The saved card was not found.

patch/saved-cards/{cardRef}

### **Request samples**

Content type

application/json

{

  - "expiry_month": 1,
  - "expiry_year": 2020

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "cardRef": "string"

}

# Customers

## Get multiple customers

Returns an array of customers

Authorizations:

*BasicAuthentication*

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |
| active | booleanThe status of the customer. |
| customer_number | stringThe customer_number of the customer. |

### Responses

**200** The customers were returned successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

get/customers

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "identifier": "string",
      - "customer_number": "string",
      - "first_name": "string",
      - "last_name": "string",
      - "email": "string",
      - "website": "string",
      - "phone": "string",
      - "alternate_phone": "string",
      - "billing_info": {},
      - "shipping_info": {},
      - "active": true,
      - "note": "string",
      - "id": 1
  - }

]

## Create a customer

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| identifierrequired | string <= 255 charactersSomething that identifies the customer, e.g. the customer's name or company. |
| customer_number | string <= 255 charactersA custom identifier. |
| first_name | string <= 255 characters |
| last_name | string <= 255 characters |
| email | string <emails> <= 255 characters |
| website | string <= 255 characters |
| phone | string <= 50 charactersNote: Phone numbers must not include parentheses combined with dashes (e.g. (123)-456-7890). Submit digits without parentheses instead, such as 123-456-7890 or +11234567890. |
| alternate_phone | string <= 50 charactersNote: Phone numbers must not include parentheses combined with dashes (e.g. (123)-456-7890). Submit digits without parentheses instead, such as 123-456-7890 or +11234567890. |
| billing_info | object (Address) |
| shipping_info | object (Address) |
| active | booleanDefault: true |
| note | string <= 750 characters |

### Responses

**201** The customer was created successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**415** 'Content-Type' must be 'application/json'.

post/customers

### **Request samples**

Content type

application/json

{

  - "identifier": "string",
  - "customer_number": "string",
  - "first_name": "string",
  - "last_name": "string",
  - "email": "string",
  - "website": "string",
  - "phone": "string",
  - "alternate_phone": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "active": true,
  - "note": "string"

}

### **Response samples**

  - ****201****

Content type

application/json

{

  - "identifier": "string",
  - "customer_number": "string",
  - "first_name": "string",
  - "last_name": "string",
  - "email": "string",
  - "website": "string",
  - "phone": "string",
  - "alternate_phone": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "active": true,
  - "note": "string",
  - "id": 1

}

## Create a customer from a transaction

This will create a new customer using the information from the referenced transaction. A payment method can subsequently be created using the transaction as the source. Any field provided in the body will override the data from the transaction. A new customer will be created even if the transaction is already linked to an existing customer. If the transaction is not already linked to a customer, it will be linked to the newly created customer.

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| reference_numberrequired | integer >= 1Reference number for the transaction. |
| identifier | string <= 255 charactersSomething that identifies the customer, e.g. the customer's name or company. |
| customer_number | string <= 255 charactersA custom identifier. |
| first_name | string <= 255 characters |
| last_name | string <= 255 characters |
| email | string <emails> <= 255 characters |
| website | string <= 255 characters |
| phone | string <= 50 charactersNote: Phone numbers must not include parentheses combined with dashes (e.g. (123)-456-7890). Submit digits without parentheses instead, such as 123-456-7890 or +11234567890. |
| alternate_phone | string <= 50 charactersNote: Phone numbers must not include parentheses combined with dashes (e.g. (123)-456-7890). Submit digits without parentheses instead, such as 123-456-7890 or +11234567890. |
| billing_info | object (Address) |
| shipping_info | object (Address) |
| active | booleanDefault: true |
| note | string <= 750 characters |

### Responses

**201** The customer was created successfully.

**400** The body was invalid.

**401** Credentials are missing or invalid.

**404** The transaction was not found.

**415** 'Content-Type' must be 'application/json'.

post/customers/create-from-transaction

### **Request samples**

Content type

application/json

{

  - "identifier": "string",
  - "customer_number": "string",
  - "first_name": "string",
  - "last_name": "string",
  - "email": "string",
  - "website": "string",
  - "phone": "string",
  - "alternate_phone": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "active": true,
  - "note": "string",
  - "reference_number": 1

}

### **Response samples**

  - ****201****

Content type

application/json

{

  - "identifier": "string",
  - "customer_number": "string",
  - "first_name": "string",
  - "last_name": "string",
  - "email": "string",
  - "website": "string",
  - "phone": "string",
  - "alternate_phone": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "active": true,
  - "note": "string",
  - "id": 1

}

## Get a single customer

Returns a single customers by ID number

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The customer ID. |

### Responses

**200** The customer was returned successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The customer was not found.

get/customers/{id}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "identifier": "string",
  - "customer_number": "string",
  - "first_name": "string",
  - "last_name": "string",
  - "email": "string",
  - "website": "string",
  - "phone": "string",
  - "alternate_phone": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "active": true,
  - "note": "string",
  - "id": 1

}

## Update a customer

Updates a single customer by ID number

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The customer ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| identifier | string <= 255 charactersSomething that identifies the customer, e.g. the customer's name or company. |
| customer_number | string <= 255 charactersA custom identifier. |
| first_name | string <= 255 characters |
| last_name | string <= 255 characters |
| email | string <emails> <= 255 characters |
| website | string <= 255 characters |
| phone | string <= 50 charactersNote: Phone numbers must not include parentheses combined with dashes (e.g. (123)-456-7890). Submit digits without parentheses instead, such as 123-456-7890 or +11234567890. |
| alternate_phone | string <= 50 charactersNote: Phone numbers must not include parentheses combined with dashes (e.g. (123)-456-7890). Submit digits without parentheses instead, such as 123-456-7890 or +11234567890. |
| billing_info | object (Address) |
| shipping_info | object (Address) |
| active | booleanDefault: true |
| note | string <= 750 characters |

### Responses

**200** The customer was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The customer was not found.

patch/customers/{id}

### **Request samples**

Content type

application/json

{

  - "identifier": "string",
  - "customer_number": "string",
  - "first_name": "string",
  - "last_name": "string",
  - "email": "string",
  - "website": "string",
  - "phone": "string",
  - "alternate_phone": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "active": true,
  - "note": "string"

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "identifier": "string",
  - "customer_number": "string",
  - "first_name": "string",
  - "last_name": "string",
  - "email": "string",
  - "website": "string",
  - "phone": "string",
  - "alternate_phone": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "active": true,
  - "note": "string",
  - "id": 1

}

## Delete a customer

Delete a single customer by customer ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The customer ID. |

### Responses

**204** The customer was deleted successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The customer was not found.

**409** The customer is linked to active recurring schedules.

delete/customers/{id}

## Get payment methods for a customer

Returns the payment methods for the specified customer

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The customer ID. |

##### query Parameters

|  |  |
| :-: | :-: |
| type | stringEnum: "card" "check" "daf"Filter by payment method type. |
| is_default | booleanIf true, only default payment methods are returned. If false, only non-default payment methods are returned. Omit to return all. |

### Responses

**200** The payment methods were returned successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The customer was not found.

get/customers/{id}/payment-methods

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 1,
      - "customer_id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "avs_address": "string",
      - "avs_zip": "string",
      - "name": "string",
      - "expiry_month": 1,
      - "expiry_year": 2020,
      - "is_default": true,
      - "payment_method_type": "card",
      - "card_type": "Visa",
      - "bin": "string",
      - "bin_details": {},
      - "last4": "stri"
  - }

]

## Create a payment method

Creates a payment method for the specified customer.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The customer ID. |

##### Request Body schema: application/json

One of Create Credit Card Payment MethodCreate Check Payment MethodCreate DAF Card Payment MethodCreate Payment Method From Source

|  |  |
| :-: | :-: |
| cardrequired | string [ 14 .. 16 ] characters ^\\d+$Card number |
| expiry_monthrequired | integer [ 1 .. 12 ] |
| expiry_yearrequired | integer [ 2020 .. 9999 ] |
| avs_address | string <= 255 charactersBilling address for the card. |
| avs_zip | string <= 50 charactersBilling zip code for the card.While not required, this field should be populated for fraud prevention and to obtain the best rate for E-commerce credit card transactions. |
| name | string <= 255 charactersThe name on the account. |
| is_default | booleanWhether this is the default payment method for the customer. |

### Responses

**201** The payment method was created successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The customer was not found.

**409** A payment method with these details already exists for this customer.

**415** 'Content-Type' must be 'application/json'.

post/customers/{id}/payment-methods

### **Request samples**

Content type

application/json

Example

Create Credit Card Payment MethodCreate Check Payment MethodCreate DAF Card Payment MethodCreate Payment Method From Source

Create Credit Card Payment Method

{

  - "avs_address": "string",
  - "avs_zip": "string",
  - "name": "string",
  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "is_default": true,
  - "card": "stringstringst"

}

### **Response samples**

  - ****201****
  - ****409****

Content type

application/json

Example

Credit Card Payment MethodCheck Payment MethodDAF Card Payment Method

Credit Card Payment Method

{

  - "id": 1,
  - "customer_id": 1,
  - "created_at": "2019-08-24T14:15:22Z",
  - "avs_address": "string",
  - "avs_zip": "string",
  - "name": "string",
  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "is_default": true,
  - "payment_method_type": "card",
  - "card_type": "Visa",
  - "bin": "string",
  - "bin_details": {
      
      - "type": "C"
  - },
  - "last4": "stri"

}

## Get recurring schedules for a customer

Returns the recurring schedules for the specified customer

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The customer ID. |

### Responses

**200** The recurring schedules were returned successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The customer was not found.

get/customers/{id}/recurring-schedules

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "title": "string",
      - "frequency": "daily",
      - "amount": 0.01,
      - "amount_details": {},
      - "next_run_date": "2019-08-24",
      - "num_left": 0,
      - "payment_method_id": 1,
      - "active": true,
      - "receipt_email": "string",
      - "custom_fields": {},
      - "status": "active",
      - "prev_run_date": "2019-08-24",
      - "transaction_count": 0,
      - "id": 1,
      - "customer_id": 1,
      - "created_at": "2019-08-24T14:15:22Z"
  - }

]

## Create a recurring schedule

Creates a recurring schedule for the specified customer.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The customer ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| titlerequired | string <= 255 characters |
| amountrequired | number [ 0.01 .. 20000000 ]Amount to bill.If a mandatory surcharge is set by the ISO/MSP, the actual amount charged could be different than the amount submitted in this field. |
| payment_method_idrequired | integer >= 1Payment method ID |
| frequency | stringDefault: "monthly"Enum: "daily" "weekly" "biweekly" "monthly" "bimonthly" "quarterly" "biannually" "annually" |
| amount_details | objectBreakdown of the amount. The gateway will not validate that these numbers are correct. |
| next_run_date | string <date>Next date (in EST) that the schedule will run. This must be after today's date. The default is tomorrow in EST. |
| num_left | integer >= 0Default: 0Number of times the schedule has left to bill. Set to 0 for ongoing. |
| active | booleanDefault: true |
| receipt_email | string <emails> <= 255 charactersAn email address to send a customer receipt to each time the schedule runs. |
| custom_fields | object (CustomFields) |
| use_this_source_key | booleanDefault: falseBy default, recurring transactions use the Recurring source key. Set this field to true to use the source key that this request authenticated with. |

### Responses

**201** The recurring schedule was created successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The customer was not found.

**415** 'Content-Type' must be 'application/json'.

post/customers/{id}/recurring-schedules

### **Request samples**

Content type

application/json

{

  - "title": "string",
  - "frequency": "daily",
  - "amount": 0.01,
  - "amount_details": {
      
      - "tax_percent": 999.9999,
      - "surcharge": 20000000
  - },
  - "next_run_date": "2019-08-24",
  - "num_left": 0,
  - "payment_method_id": 1,
  - "active": true,
  - "receipt_email": "string",
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "use_this_source_key": false

}

### **Response samples**

  - ****201****

Content type

application/json

{

  - "title": "string",
  - "frequency": "daily",
  - "amount": 0.01,
  - "amount_details": {
      
      - "tax_percent": 999.9999,
      - "surcharge": 20000000
  - },
  - "next_run_date": "2019-08-24",
  - "num_left": 0,
  - "payment_method_id": 1,
  - "active": true,
  - "receipt_email": "string",
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "status": "active",
  - "prev_run_date": "2019-08-24",
  - "transaction_count": 0,
  - "id": 1,
  - "customer_id": 1,
  - "created_at": "2019-08-24T14:15:22Z"

}

## Get transactions for a customer

Get the transactions for the specified customer.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The customer ID. |

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| status | Array of stringsItems Enum: "captured" "pending" "reserve" "originated" "returned" "cancelled" "queued" "declined" "error" "settled" "voided" "approved" "blocked" "expired"The transaction status(es) to filter by. Multiple values can be sent, separated by commas. |
| payment_type | Array of stringsItems Enum: "credit_card" "check" "cash"The transaction payment type(s) to filter by. Multiple values can be sent, separated by commas. |
| settled_date | string <date>The settled date in UTC to filter for. This will exclude transactions processed more than 30 days before the specified settlement date, regardless of the date_from query parameter. |
| date_field | stringDefault: "created_at"Enum: "settled_at" "created_at"The date event to filter by. This field only has an effect when combined with date_from and date_to filters |
| date_from | integer or stringThe earliest date to search. This will be rounded down to the beginning of the day in UTC. |
| date_to | integer or stringThe latest date to search. This will be rounded up to the end of the day in UTC. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |

### Responses

**200** The transactions were retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The customer was not found.

get/customers/{id}/transactions

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "settled_date": "2019-08-24",
      - "amount_details": {},
      - "transaction_details": {},
      - "customer": {},
      - "status_details": {},
      - "billing_info": {},
      - "shipping_info": {},
      - "custom_fields": {},
      - "card_details": {}
  - }

]

# Payment Methods

Payment Methods are stored credit cards or bank account information.

## Get all payment methods

Returns a paginated list of all payment methods.

Authorizations:

*BasicAuthentication*

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |
| type | stringEnum: "card" "check" "daf"Filter by payment method type. |
| is_default | booleanIf true, only default payment methods are returned. If false, only non-default payment methods are returned. Omit to return all. |

### Responses

**200** The payment methods were retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

get/payment-methods

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 1,
      - "customer_id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "avs_address": "string",
      - "avs_zip": "string",
      - "name": "string",
      - "expiry_month": 1,
      - "expiry_year": 2020,
      - "is_default": true,
      - "payment_method_type": "card",
      - "card_type": "Visa",
      - "bin": "string",
      - "bin_details": {},
      - "last4": "stri"
  - }

]

## Get a single payment method

Get a single payment method by payment method ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The payment method ID. |

### Responses

**200** The payment method was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The payment method was not found.

get/payment-methods/{id}

### **Response samples**

  - ****200****

Content type

application/json

Example

Credit Card Payment MethodCheck Payment MethodDAF Card Payment Method

Credit Card Payment Method

{

  - "id": 1,
  - "customer_id": 1,
  - "created_at": "2019-08-24T14:15:22Z",
  - "avs_address": "string",
  - "avs_zip": "string",
  - "name": "string",
  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "is_default": true,
  - "payment_method_type": "card",
  - "card_type": "Visa",
  - "bin": "string",
  - "bin_details": {
      
      - "type": "C"
  - },
  - "last4": "stri"

}

## Update a payment method

Updates a payment method by ID number

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The payment method ID. |

##### Request Body schema: application/json

One of Credit Card Payment MethodCheck Payment MethodDAF Card Payment Method

|  |  |
| :-: | :-: |
| avs_address | string <= 255 charactersBilling address for the card. |
| avs_zip | string <= 50 charactersBilling zip code for the card.While not required, this field should be populated for fraud prevention and to obtain the best rate for E-commerce credit card transactions. |
| name | string <= 255 charactersThe name on the account. |
| expiry_month | integer [ 1 .. 12 ] |
| expiry_year | integer [ 2020 .. 9999 ] |
| is_default | booleanWhether this is the default payment method for the customer. |

### Responses

**200** The payment method was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The payment method was not found.

patch/payment-methods/{id}

### **Request samples**

Content type

application/json

Example

Credit Card Payment MethodCheck Payment MethodDAF Card Payment Method

Credit Card Payment Method

{

  - "avs_address": "string",
  - "avs_zip": "string",
  - "name": "string",
  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "is_default": true

}

### **Response samples**

  - ****200****

Content type

application/json

Example

Credit Card Payment MethodCheck Payment MethodDAF Card Payment Method

Credit Card Payment Method

{

  - "id": 1,
  - "customer_id": 1,
  - "created_at": "2019-08-24T14:15:22Z",
  - "avs_address": "string",
  - "avs_zip": "string",
  - "name": "string",
  - "expiry_month": 1,
  - "expiry_year": 2020,
  - "is_default": true,
  - "payment_method_type": "card",
  - "card_type": "Visa",
  - "bin": "string",
  - "bin_details": {
      
      - "type": "C"
  - },
  - "last4": "stri"

}

## Delete a payment method

Delete a single payment method by payment method ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The payment method ID. |

### Responses

**204** The payment method was deleted successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The payment method was not found.

**409** The payment method is linked to active recurring schedules.

delete/payment-methods/{id}

## Get recurring schedules for a payment method

Returns the recurring schedules for the specified payment method

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The payment method ID. |

### Responses

**200** The recurring schedules were returned successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The payment method was not found.

get/payment-methods/{id}/recurring-schedules

### **Response samples**

  - ****200****

Content type

application/json

{

  - "title": "string",
  - "frequency": "daily",
  - "amount": 0.01,
  - "amount_details": {
      
      - "tax_percent": 999.9999,
      - "surcharge": 20000000
  - },
  - "next_run_date": "2019-08-24",
  - "num_left": 0,
  - "payment_method_id": 1,
  - "active": true,
  - "receipt_email": "string",
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "status": "active",
  - "prev_run_date": "2019-08-24",
  - "transaction_count": 0,
  - "id": 1,
  - "customer_id": 1,
  - "created_at": "2019-08-24T14:15:22Z"

}

# Recurring Schedules

## Get all recurring schedules

Returns a paginated list of all recurring schedules.

Authorizations:

*BasicAuthentication*

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |

### Responses

**200** The recurring schedules were retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

get/recurring-schedules

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "title": "string",
      - "frequency": "daily",
      - "amount": 0.01,
      - "amount_details": {},
      - "next_run_date": "2019-08-24",
      - "num_left": 0,
      - "payment_method_id": 1,
      - "active": true,
      - "receipt_email": "string",
      - "custom_fields": {},
      - "status": "active",
      - "prev_run_date": "2019-08-24",
      - "transaction_count": 0,
      - "id": 1,
      - "customer_id": 1,
      - "created_at": "2019-08-24T14:15:22Z"
  - }

]

## Get a single recurring schedule

Get a single recurring schedules by ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The recurring schedule ID. |

### Responses

**200** The recurring schedule was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The recurring schedule was not found.

get/recurring-schedules/{id}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "title": "string",
  - "frequency": "daily",
  - "amount": 0.01,
  - "amount_details": {
      
      - "tax_percent": 999.9999,
      - "surcharge": 20000000
  - },
  - "next_run_date": "2019-08-24",
  - "num_left": 0,
  - "payment_method_id": 1,
  - "active": true,
  - "receipt_email": "string",
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "status": "active",
  - "prev_run_date": "2019-08-24",
  - "transaction_count": 0,
  - "id": 1,
  - "customer_id": 1,
  - "created_at": "2019-08-24T14:15:22Z"

}

## Update a recurring schedule

Updates a recurring schedule by ID number.

If custom_fields is submitted, it will replace all existing custom fields on the schedule.

If amount_details is provided, the amount field must also be included in the request.

If the schedule was created with amount_details and a subsequent update changes the amount without including amount_details, the existing tax and surcharge values will remain unchanged. This will likely result in an out-of-balance error when the schedule runs, since the new subtotal will not account for the existing tax and surcharge breakdown.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The recurring schedule ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| title | string <= 255 characters |
| frequency | stringDefault: "monthly"Enum: "daily" "weekly" "biweekly" "monthly" "bimonthly" "quarterly" "biannually" "annually" |
| amount | number [ 0.01 .. 20000000 ]Amount to bill.If a mandatory surcharge is set by the ISO/MSP, the actual amount charged could be different than the amount submitted in this field. |
| amount_details | objectBreakdown of the amount. The gateway will not validate that these numbers are correct. |
| next_run_date | string <date>Next date (in EST) that the schedule will run. This must be after today's date. The default is tomorrow in EST. |
| num_left | integer >= 0Default: 0Number of times the schedule has left to bill. Set to 0 for ongoing. |
| payment_method_id | integer >= 1Payment method ID |
| active | booleanDefault: true |
| receipt_email | string <emails> <= 255 charactersAn email address to send a customer receipt to each time the schedule runs. |
| custom_fields | object (CustomFields) |

### Responses

**200** The recurring schedule was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The recurring schedule was not found.

**409** The schedule cannot be reactivated because its payment method was deleted.

patch/recurring-schedules/{id}

### **Request samples**

Content type

application/json

{

  - "title": "string",
  - "frequency": "daily",
  - "amount": 0.01,
  - "amount_details": {
      
      - "tax_percent": 999.9999,
      - "surcharge": 20000000
  - },
  - "next_run_date": "2019-08-24",
  - "num_left": 0,
  - "payment_method_id": 1,
  - "active": true,
  - "receipt_email": "string",
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - }

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "title": "string",
  - "frequency": "daily",
  - "amount": 0.01,
  - "amount_details": {
      
      - "tax_percent": 999.9999,
      - "surcharge": 20000000
  - },
  - "next_run_date": "2019-08-24",
  - "num_left": 0,
  - "payment_method_id": 1,
  - "active": true,
  - "receipt_email": "string",
  - "custom_fields": {
      
      - "custom1": "string",
      - "custom2": "string",
      - "custom3": "string",
      - "custom4": "string",
      - "custom5": "string",
      - "custom6": "string",
      - "custom7": "string",
      - "custom8": "string",
      - "custom9": "string",
      - "custom10": "string",
      - "custom11": "string",
      - "custom12": "string",
      - "custom13": "string",
      - "custom14": "string",
      - "custom15": "string",
      - "custom16": "string",
      - "custom17": "string",
      - "custom18": "string",
      - "custom19": "string",
      - "custom20": "string"
  - },
  - "status": "active",
  - "prev_run_date": "2019-08-24",
  - "transaction_count": 0,
  - "id": 1,
  - "customer_id": 1,
  - "created_at": "2019-08-24T14:15:22Z"

}

## Delete a recurring schedule

Delete a single recurring schedule by ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The recurring schedule ID. |

### Responses

**204** The recurring schedule was deleted successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The recurring schedule was not found.

delete/recurring-schedules/{id}

## Get transactions for a recurring schedule

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The recurring schedule ID. |

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| status | Array of stringsItems Enum: "captured" "pending" "reserve" "originated" "returned" "cancelled" "queued" "declined" "error" "settled" "voided" "approved" "blocked" "expired"The transaction status(es) to filter by. Multiple values can be sent, separated by commas. |
| payment_type | Array of stringsItems Enum: "credit_card" "check" "cash"The transaction payment type(s) to filter by. Multiple values can be sent, separated by commas. |
| settled_date | string <date>The settled date in UTC to filter for. This will exclude transactions processed more than 30 days before the specified settlement date, regardless of the date_from query parameter. |
| date_field | stringDefault: "created_at"Enum: "settled_at" "created_at"The date event to filter by. This field only has an effect when combined with date_from and date_to filters |
| date_from | integer or stringThe earliest date to search. This will be rounded down to the beginning of the day in UTC. |
| date_to | integer or stringThe latest date to search. This will be rounded up to the end of the day in UTC. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |

### Responses

**200** The transactions were retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The recurring schedule was not found.

get/recurring-schedules/{id}/transactions

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 1,
      - "created_at": "2019-08-24T14:15:22Z",
      - "settled_date": "2019-08-24",
      - "amount_details": {},
      - "transaction_details": {},
      - "customer": {},
      - "status_details": {},
      - "billing_info": {},
      - "shipping_info": {},
      - "custom_fields": {},
      - "card_details": {}
  - }

]

# Products

## Get products

Returns a list of all products.

Authorizations:

*BasicAuthentication*

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |
| selected_fields | Array of stringsAn array of fields to return. Defaults to all available fields. Multiple values can be sent, separated by commas. |
| filter_fields | Array of stringsAn array of fields to search, used together with filter_string. Defaults to all selected fields. Multiple values can be sent, separated by commas. |
| filter_string | stringThe string to search for in all fields specified in filter_fields. |
| category_id | Array of integersAn array of category ids to filter products by. Defaults to all categories. Multiple values can be sent, separated by commas. |

### Responses

**200** Product list was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

get/products

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 0,
      - "quantity_on_order": 0,
      - "created_at": "2019-08-24T14:15:22Z",
      - "enabled": true,
      - "name": "string",
      - "manufacturer": "string",
      - "model": "string",
      - "sku": "string",
      - "upc": "string",
      - "weight": "string",
      - "url": "string",
      - "description": "string",
      - "price": 0.0001,
      - "category_id": 0,
      - "enabled_from_date": "2019-08-24",
      - "ship_weight": "string",
      - "sale_price": 0.0001,
      - "quantity_on_hand": 0,
      - "min_quantity": 1
  - }

]

## Create a new product

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| pricerequired | number [ 0.0001 .. 20000000 ]The price of the product. |
| enabled | booleanDefault: trueIf the product is currently enabled. |
| name | string <= 255 charactersThe name of the product. |
| manufacturer | string [ 1 .. 255 ] charactersThe name of the manufacturer. |
| model | string [ 1 .. 255 ] charactersThe model name. |
| sku | string [ 1 .. 255 ] charactersA SKU for the product. |
| upc | string [ 1 .. 255 ] charactersA UPC for the product. |
| weight | string [ 1 .. 255 ] charactersThe product's weight. |
| url | string [ 1 .. 255 ] charactersA web url for the product. |
| description | string [ 1 .. 255 ] charactersThe product description. |
| category_id | integerThe category that this product belongs in. |
| enabled_from_date | string <date>The date that this product is available. |
| ship_weight | string [ 1 .. 255 ] charactersThe product's shipping weight. |
| sale_price | number [ 0.0001 .. 20000000 ]The sale price of the product. |
| quantity_on_hand | integer or nullHow many of this product still remains in stock. Set to null for unlimited. |
| min_quantity | integerDefault: 1Minimum purchase quantity. |

### Responses

**201** Product was created successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

post/products

### **Request samples**

Content type

application/json

{

  - "enabled": true,
  - "name": "string",
  - "manufacturer": "string",
  - "model": "string",
  - "sku": "string",
  - "upc": "string",
  - "weight": "string",
  - "url": "string",
  - "description": "string",
  - "price": 0.0001,
  - "category_id": 0,
  - "enabled_from_date": "2019-08-24",
  - "ship_weight": "string",
  - "sale_price": 0.0001,
  - "quantity_on_hand": 0,
  - "min_quantity": 1

}

### **Response samples**

  - ****201****

Content type

application/json

{

  - "id": 0,
  - "quantity_on_order": 0,
  - "created_at": "2019-08-24T14:15:22Z",
  - "enabled": true,
  - "name": "string",
  - "manufacturer": "string",
  - "model": "string",
  - "sku": "string",
  - "upc": "string",
  - "weight": "string",
  - "url": "string",
  - "description": "string",
  - "price": 0.0001,
  - "category_id": 0,
  - "enabled_from_date": "2019-08-24",
  - "ship_weight": "string",
  - "sale_price": 0.0001,
  - "quantity_on_hand": 0,
  - "min_quantity": 1

}

## Get a single product

Returns the requested product.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The product ID. |

### Responses

**200** product was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The product was not found.

get/products/{id}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "quantity_on_order": 0,
  - "created_at": "2019-08-24T14:15:22Z",
  - "enabled": true,
  - "name": "string",
  - "manufacturer": "string",
  - "model": "string",
  - "sku": "string",
  - "upc": "string",
  - "weight": "string",
  - "url": "string",
  - "description": "string",
  - "price": 0.0001,
  - "category_id": 0,
  - "enabled_from_date": "2019-08-24",
  - "ship_weight": "string",
  - "sale_price": 0.0001,
  - "quantity_on_hand": 0,
  - "min_quantity": 1

}

## Update a product

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The product ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| enabled | booleanDefault: trueIf the product is currently enabled. |
| name | string <= 255 charactersThe name of the product. |
| manufacturer | string [ 1 .. 255 ] charactersThe name of the manufacturer. |
| model | string [ 1 .. 255 ] charactersThe model name. |
| sku | string [ 1 .. 255 ] charactersA SKU for the product. |
| upc | string [ 1 .. 255 ] charactersA UPC for the product. |
| weight | string [ 1 .. 255 ] charactersThe product's weight. |
| url | string [ 1 .. 255 ] charactersA web url for the product. |
| description | string [ 1 .. 255 ] charactersThe product description. |
| price | number [ 0.0001 .. 20000000 ]The price of the product. |
| category_id | integerThe category that this product belongs in. |
| enabled_from_date | string <date>The date that this product is available. |
| ship_weight | string [ 1 .. 255 ] charactersThe product's shipping weight. |
| sale_price | number [ 0.0001 .. 20000000 ]The sale price of the product. |
| quantity_on_hand | integer or nullHow many of this product still remains in stock. Set to null for unlimited. |
| min_quantity | integerDefault: 1Minimum purchase quantity. |

### Responses

**200** Product was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The product was not found.

patch/products/{id}

### **Request samples**

Content type

application/json

{

  - "enabled": true,
  - "name": "string",
  - "manufacturer": "string",
  - "model": "string",
  - "sku": "string",
  - "upc": "string",
  - "weight": "string",
  - "url": "string",
  - "description": "string",
  - "price": 0.0001,
  - "category_id": 0,
  - "enabled_from_date": "2019-08-24",
  - "ship_weight": "string",
  - "sale_price": 0.0001,
  - "quantity_on_hand": 0,
  - "min_quantity": 1

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "quantity_on_order": 0,
  - "created_at": "2019-08-24T14:15:22Z",
  - "enabled": true,
  - "name": "string",
  - "manufacturer": "string",
  - "model": "string",
  - "sku": "string",
  - "upc": "string",
  - "weight": "string",
  - "url": "string",
  - "description": "string",
  - "price": 0.0001,
  - "category_id": 0,
  - "enabled_from_date": "2019-08-24",
  - "ship_weight": "string",
  - "sale_price": 0.0001,
  - "quantity_on_hand": 0,
  - "min_quantity": 1

}

## Delete a product

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The product ID. |

### Responses

**204** Product was deleted successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The product was not found.

**409** This product is in use by an invoice, and cannot be deleted.

delete/products/{id}

# Categories

## Get all categories

Returns a list of all product categories.

Authorizations:

*BasicAuthentication*

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "asc"Enum: "asc" "desc"The sort order. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |
| parent_id | integerFor subcategories, set this field to the parent category Id. |

### Responses

**200** Category list was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

get/products/categories

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 0,
      - "name": "string",
      - "parent_id": null
  - }

]

## Create a new category

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| namerequired | stringThe name of the category. |
| parent_id | integer or nullDefault: nullFor subcategories, this field is the parent category ID. |

### Responses

**201** Category was created successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**409** A category already exists with the same name.

post/products/categories

### **Request samples**

Content type

application/json

{

  - "name": "string",
  - "parent_id": null

}

### **Response samples**

  - ****201****

Content type

application/json

{

  - "id": 0,
  - "name": "string",
  - "parent_id": null

}

## Get a single category

Returns the requested category.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The category ID. |

### Responses

**200** category was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The category was not found.

get/products/categories/{id}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "name": "string",
  - "parent_id": null

}

## Update a category

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The category ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| name | stringThe name of the category. |
| parent_id | integer or nullDefault: nullFor subcategories, this field is the parent category ID. |

### Responses

**200** Category was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The category was not found.

**409** A category already exists with the same name.

patch/products/categories/{id}

### **Request samples**

Content type

application/json

{

  - "name": "string",
  - "parent_id": null

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "name": "string",
  - "parent_id": null

}

## Delete a category

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The category ID. |

### Responses

**204** Category was deleted successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The category was not found.

**409** The category contains products, and cannot be deleted.

delete/products/categories/{id}

# Invoices

## Get all invoices

Returns a list of invoices.

Authorizations:

*BasicAuthentication*

##### query Parameters

|  |  |
| :-: | :-: |
| order | stringDefault: "desc"Enum: "asc" "desc"The sort order. |
| order_by | stringDefault: "id"Enum: "id" "number" "status" "created_at" "customer_company" "due_date" "total_amount"The column to order by. |
| limit | integer [ 1 .. 100 ]Default: 10The maximum number of results to return. |
| offset | integer >= 0The 0-based offset to start from. |
| selected_fields | Array of stringsAn array of fields to return. Defaults to all available fields. Multiple values can be sent, separated by commas. |
| product_id | integerA product ID to filter by. |
| customer_ids | Array of integersThe customer ID(s) to filter by. Multiple values can be sent, separated by commas. |
| statuses | Array of stringsItems Enum: "canceled" "paid" "partially paid" "sent" "viewed" "authorized" "saved"The invoice status(es) to filter by. Multiple values can be sent, separated by commas. |
| amount | numberFilter invoices by amount. |
| number | stringFilter invoices by invoice number. |
| due_date | string <date>Filter invoices by due date. |
| created_date | string <date>Filter invoices by created date. (Note: this is not the invoice date). |

### Responses

**200** Invoice list was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

get/invoices

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 0,
      - "status": "canceled",
      - "to_email": "string",
      - "sub_total_amount": 0,
      - "total_amount": 0,
      - "due_amount": 0,
      - "paid_amount": 0,
      - "tax": 0,
      - "created_at": "2019-08-24T14:15:22Z",
      - "products": [],
      - "payment_link": "string",
      - "customer_id": null,
      - "number": null,
      - "customer_company": "string",
      - "customer_email": "string",
      - "billing_info": {},
      - "shipping_info": {},
      - "date": "2019-08-24",
      - "due_date": "2019-08-24",
      - "note": "string",
      - "tax_percent": 100,
      - "discount": {},
      - "requirement": {},
      - "surcharge": {},
      - "terms": "string",
      - "action": "charge"
  - }

]

## Create a new invoice

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| productsrequired | Array of objectsA list of products in the invoice. |
| customer_id | integer or nullDefault: nullThe customer ID to send the invoice to. Can be NULL if customer is not saved. |
| number | string or nullDefault: nullThe invoice number. Can be alphanumeric.If set to NULL, will increment the highest numeric invoice number. |
| customer_company | string <= 255 charactersThe customer name.If invoice is linked to a customer and this field is omitted, it will be populated from the customer. |
| customer_email | string <emails> <= 255 charactersThe customer email.If invoice is linked to a customer and this field is omitted, it will be populated from the customer. |
| billing_info | objectThe customer billing info.If invoice is linked to a customer and this field is omitted, it will be populated from the customer. |
| shipping_info | objectThe customer shipping info.If invoice is linked to a customer and this field is omitted, it will be populated from the customer. |
| date | string <date>The invoice date.Defaults to today's date. |
| due_date | string <date>The date the invoice is due.Defaults to 30 days from invoice date. |
| note | stringA note to attach to the invoice. |
| tax_percent | number [ 0 .. 100 ]The tax percent applied to all taxable products on the invoice. |
| discount | objectOptional discount to apply to the invoice pre tax total. |
| requirement | objectTotal amount that is required with first payment. Defaults to full due amount. |
| surcharge | objectAn optional surcharge to be applied to card or ACH payments. This field will be overwritten if the ISO/MSP sets a mandatory surcharge. |
| terms | stringAdditional terms to attach to the invoice. |
| action | stringDefault: "charge"Enum: "charge" "authorize"The action to process the invoice. |
| send_invoice | booleanDefault: falseFlag to send invoice to immediately send invoice to customer for payment. Set to false to save a draft. |
| email_info | object (InvoiceEmailInfo)An object containing information related to sending a customer invoice. |

### Responses

**200** Invoice was created successfully, but there were other failures with the request.

**201** Invoice was created successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

post/invoices

### **Request samples**

Content type

application/json

{

  - "customer_id": null,
  - "number": null,
  - "customer_company": "string",
  - "customer_email": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "date": "2019-08-24",
  - "due_date": "2019-08-24",
  - "note": "string",
  - "tax_percent": 100,
  - "discount": {
      
      - "value": 0,
      - "type": "percent"
  - },
  - "requirement": {
      
      - "value": 100,
      - "type": "percent"
  - },
  - "surcharge": {
      
      - "card": {},
      - "ach": {}
  - },
  - "terms": "string",
  - "action": "charge",
  - "products": [
      
      - {}
  - ],
  - "send_invoice": false,
  - "email_info": {
      
      - "body": "Dear {customer_name},\\n\\nPlease see the Invoice {invoice_number} attached.",
      - "subject": "Invoice {invoice_number} from {merchant_company}",
      - "to": [],
      - "sms_number": [],
      - "attach_invoice": true
  - }

}

### **Response samples**

  - ****200****
  - ****201****

Content type

application/json

{

  - "messages": [
      
      - "string"
  - ],
  - "invoice_id": 0

}

## Get a single invoice

Returns the requested invoice.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

### Responses

**200** Invoice was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found.

get/invoices/{id}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "status": "canceled",
  - "to_email": "string",
  - "sub_total_amount": 0,
  - "total_amount": 0,
  - "due_amount": 0,
  - "paid_amount": 0,
  - "tax": 0,
  - "created_at": "2019-08-24T14:15:22Z",
  - "products": [
      
      - {}
  - ],
  - "payment_link": "string",
  - "customer_id": null,
  - "number": null,
  - "customer_company": "string",
  - "customer_email": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "date": "2019-08-24",
  - "due_date": "2019-08-24",
  - "note": "string",
  - "tax_percent": 100,
  - "discount": {
      
      - "value": 0,
      - "type": "percent"
  - },
  - "requirement": {
      
      - "value": 100,
      - "type": "percent"
  - },
  - "surcharge": {
      
      - "card": {},
      - "ach": {}
  - },
  - "terms": "string",
  - "action": "charge"

}

## Update an invoice

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| customer_id | integer or nullDefault: nullThe customer ID to send the invoice to. Can be NULL if customer is not saved. |
| number | string or nullDefault: nullThe invoice number. Can be alphanumeric.If set to NULL, will increment the highest numeric invoice number. |
| customer_company | string <= 255 charactersThe customer name.If invoice is linked to a customer and this field is omitted, it will be populated from the customer. |
| customer_email | string <emails> <= 255 charactersThe customer email.If invoice is linked to a customer and this field is omitted, it will be populated from the customer. |
| billing_info | objectThe customer billing info.If invoice is linked to a customer and this field is omitted, it will be populated from the customer. |
| shipping_info | objectThe customer shipping info.If invoice is linked to a customer and this field is omitted, it will be populated from the customer. |
| date | string <date>The invoice date.Defaults to today's date. |
| due_date | string <date>The date the invoice is due.Defaults to 30 days from invoice date. |
| note | stringA note to attach to the invoice. |
| tax_percent | number [ 0 .. 100 ]The tax percent applied to all taxable products on the invoice. |
| discount | objectOptional discount to apply to the invoice pre tax total. |
| requirement | objectTotal amount that is required with first payment. Defaults to full due amount. |
| surcharge | objectAn optional surcharge to be applied to card or ACH payments. This field will be overwritten if the ISO/MSP sets a mandatory surcharge. |
| terms | stringAdditional terms to attach to the invoice. |
| action | stringDefault: "charge"Enum: "charge" "authorize"The action to process the invoice. |

### Responses

**200** Invoice was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found.

**422** The invoice cannot be updated once it has been paid or cancelled.

patch/invoices/{id}

### **Request samples**

Content type

application/json

{

  - "customer_id": null,
  - "number": null,
  - "customer_company": "string",
  - "customer_email": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "date": "2019-08-24",
  - "due_date": "2019-08-24",
  - "note": "string",
  - "tax_percent": 100,
  - "discount": {
      
      - "value": 0,
      - "type": "percent"
  - },
  - "requirement": {
      
      - "value": 100,
      - "type": "percent"
  - },
  - "surcharge": {
      
      - "card": {},
      - "ach": {}
  - },
  - "terms": "string",
  - "action": "charge"

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "status": "canceled",
  - "to_email": "string",
  - "sub_total_amount": 0,
  - "total_amount": 0,
  - "due_amount": 0,
  - "paid_amount": 0,
  - "tax": 0,
  - "created_at": "2019-08-24T14:15:22Z",
  - "products": [
      
      - {}
  - ],
  - "payment_link": "string",
  - "customer_id": null,
  - "number": null,
  - "customer_company": "string",
  - "customer_email": "string",
  - "billing_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "shipping_info": {
      
      - "first_name": "string",
      - "last_name": "string",
      - "street": "string",
      - "street2": "string",
      - "state": "string",
      - "city": "string",
      - "zip": "string",
      - "country": "string",
      - "phone": "string"
  - },
  - "date": "2019-08-24",
  - "due_date": "2019-08-24",
  - "note": "string",
  - "tax_percent": 100,
  - "discount": {
      
      - "value": 0,
      - "type": "percent"
  - },
  - "requirement": {
      
      - "value": 100,
      - "type": "percent"
  - },
  - "surcharge": {
      
      - "card": {},
      - "ach": {}
  - },
  - "terms": "string",
  - "action": "charge"

}

## Delete an invoice

An invoice can only be deleted before a payment is made.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

### Responses

**204** Invoice was deleted successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found.

**422** The invoice cannot be deleted.

delete/invoices/{id}

## Send an existing invoice

An invoice can only be sent before a payment is made. Once a payment is made, you must use the Request final payment endpoint.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| body | stringDefault: "Dear {customer_name},\\n\\nPlease see the Invoice {invoice_number} attached."An email body.The default value will fill in the templated fields. If you supply a body text, it will be sent exactly as supplied without any parsing. However, you can add special escape characters such as \\n for new-line |
| subject | stringDefault: "Invoice {invoice_number} from {merchant_company}"The email subject.The default value will fill in the templated fields. If you supply a subject text, it will be sent exactly as supplied without any parsing. |
| to | Array of strings <emails>A list of email addresses to send to. If not supplied, it will be populated from the customer_email field. |
| sms_number | Array of stringsA list of numbers to send an sms to. |
| attach_invoice | booleanDefault: trueSpecify if system invoice should be attached to the email. |

### Responses

**204** Invoice was sent successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found.

**422** The invoice cannot be sent.

post/invoices/{id}/send

### **Request samples**

Content type

application/json

{

  - "body": "Dear {customer_name},\\n\\nPlease see the Invoice {invoice_number} attached.",
  - "subject": "Invoice {invoice_number} from {merchant_company}",
  - "to": [
      
      - "string"
  - ],
  - "sms_number": [
      
      - "string"
  - ],
  - "attach_invoice": true

}

## Cancel an existing invoice

An invoice can only be canceled once it is sent, but before a payment is made.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

### Responses

**204** Invoice was canceled successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found.

**422** The invoice cannot be canceled.

post/invoices/{id}/cancel

## Reactivate a canceled invoice

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| body | stringDefault: "Dear {customer_name},\\n\\nPlease see the Invoice {invoice_number} attached."An email body.The default value will fill in the templated fields. If you supply a body text, it will be sent exactly as supplied without any parsing. However, you can add special escape characters such as \\n for new-line |
| subject | stringDefault: "Reactivated Invoice {invoice_number} from {merchant_company}"The email subject.The default value will fill in the templated fields. If you supply a subject text, it will be sent exactly as supplied without any parsing. |
| to | Array of strings <emails>A list of email addresses to send to. If not supplied, it will be populated from the customer_email field. |
| sms_number | Array of stringsA list of numbers to send an sms to. |
| attach_invoice | booleanDefault: trueSpecify if system invoice should be attached to the email. |

### Responses

**204** Invoice was reactivated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found.

**422** The invoice cannot be reactivated because it has not been canceled.

post/invoices/{id}/reactivate

### **Request samples**

Content type

application/json

{

  - "body": "Dear {customer_name},\\n\\nPlease see the Invoice {invoice_number} attached.",
  - "subject": "Reactivated Invoice {invoice_number} from {merchant_company}",
  - "to": [
      
      - "string"
  - ],
  - "sms_number": [
      
      - "string"
  - ],
  - "attach_invoice": true

}

## Request final payment for an invoice

Final payment can only be requested for an active invoice that is partially paid.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| body | stringDefault: "Dear {customer_name},\\n\\nPlease see the Invoice {invoice_number} attached."An email body.The default value will fill in the templated fields. If you supply a body text, it will be sent exactly as supplied without any parsing. However, you can add special escape characters such as \\n for new-line |
| subject | stringDefault: "Invoice {invoice_number} from {merchant_company}"The email subject.The default value will fill in the templated fields. If you supply a subject text, it will be sent exactly as supplied without any parsing. |
| to | Array of strings <emails>A list of email addresses to send to. If not supplied, it will be populated from the customer_email field. |
| sms_number | Array of stringsA list of numbers to send an sms to. |
| attach_invoice | booleanDefault: trueSpecify if system invoice should be attached to the email. |

### Responses

**204** Payment request was sent successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found.

**422** The request cannot be sent.

post/invoices/{id}/request-final

### **Request samples**

Content type

application/json

{

  - "body": "Dear {customer_name},\\n\\nPlease see the Invoice {invoice_number} attached.",
  - "subject": "Invoice {invoice_number} from {merchant_company}",
  - "to": [
      
      - "string"
  - ],
  - "sms_number": [
      
      - "string"
  - ],
  - "attach_invoice": true

}

# Invoice Products

## List products on an invoice

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

### Responses

**200** Products retrieved successfully.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found.

get/invoices/{id}/products

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 0,
      - "product_id": null,
      - "name": "string",
      - "description": "string",
      - "price": 20000000,
      - "quantity": 0,
      - "taxable": false,
      - "subtotal": 0
  - }

]

## Add a product to an invoice

Adds a line item to the invoice.

quantity is required. price is required unless product_id is set, in which case it is populated from the catalog.

When product_id is set, name, description, and taxable are also populated from the catalog product if not supplied. Values sent in the request take precedence over catalog values.

A product_id may appear at most once on an invoice.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| quantityrequired | number decimal places <= 4 >= 0The quantity of this product. |
| product_id | integer or nullDefault: nullA product ID that product is linked to. |
| name | string or nullThe product name. |
| description | string or nullThe product description.Can be omitted if product_id is set. |
| price | number [ 0 .. 20000000 ]The product price.Must be set if product_id is null. |
| taxable | booleanDefault: falseIndicates if the product is taxable. |

### Responses

**201** The product was added successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice was not found, or the supplied product_id does not exist for this merchant.

**409** The invoice already has a line item with the supplied product_id.

**422** The invoice cannot be edited once it has been paid or cancelled.

post/invoices/{id}/products

### **Request samples**

Content type

application/json

{

  - "product_id": null,
  - "name": "string",
  - "description": "string",
  - "price": 20000000,
  - "quantity": 0,
  - "taxable": false

}

### **Response samples**

  - ****201****

Content type

application/json

{

  - "id": 0,
  - "product_id": null,
  - "name": "string",
  - "description": "string",
  - "price": 20000000,
  - "quantity": 0,
  - "taxable": false,
  - "subtotal": 0

}

## Update a product on an invoice

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |
| invoiceProductIdrequired | integer >= 1The invoice product (line item) ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| name | string or nullThe product name. |
| description | string or nullThe product description. |
| price | number [ 0 .. 20000000 ]The product price. |
| quantity | number decimal places <= 4 >= 0The quantity of this product. |
| taxable | booleanWhether the product is taxable. |

### Responses

**200** Product was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice or product was not found.

**422** The invoice cannot be edited once it has been paid or cancelled.

patch/invoices/{id}/products/{invoiceProductId}

### **Request samples**

Content type

application/json

{

  - "name": "string",
  - "description": "string",
  - "price": 20000000,
  - "quantity": 0,
  - "taxable": true

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "product_id": null,
  - "name": "string",
  - "description": "string",
  - "price": 20000000,
  - "quantity": 0,
  - "taxable": false,
  - "subtotal": 0

}

## Remove a product from an invoice

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The invoice ID. |
| invoiceProductIdrequired | integer >= 1The invoice product (line item) ID. |

### Responses

**204** Product was removed successfully.

**401** Credentials are missing or invalid.

**403** You do not have permission to access this feature.

**404** The invoice or product was not found.

**422** The product cannot be removed. Reasons include:

  - The invoice has been paid or cancelled.
  - The product is the last remaining product on the invoice.

delete/invoices/{id}/products/{invoiceProductId}

# Apple Pay Session

## Get an Apple Pay session

Use this endpoint to get an Apple Pay session before processing an Apple Pay transaction.

This endpoint must be called from the browser, and requires a public API key (begins with pk_).

Authorizations:

*BasicAuthenticationPublic*

### Responses

**200** Successfully retrieved Apple Session.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**500** There was an error retrieving an Apple Session

post/apple-pay/session

### **Response samples**

  - ****200****

Content type

application/json

{ }

# Webhooks

## Get webhooks

Returns a list of all webhooks.

Authorizations:

*BasicAuthentication*

### Responses

**200** Webhook list was retrieved successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

get/webhooks

### **Response samples**

  - ****200****

Content type

application/json

[

  - {
      
      - "id": 0,
      - "signature": "string",
      - "webhook_url": "string",
      - "description": "string",
      - "active": true,
      - "events": []
  - }

]

## Create a new webhook

Authorizations:

*BasicAuthentication*

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| webhook_urlrequired | string <= 255 characters ^https://The url of the webhook. |
| description | string [ 1 .. 255 ] charactersThe webhook description. |
| active | booleanDefault: trueThe status of the webhook |
| events | Array of strings or nullList of event names to subscribe to. Null means all events. Format: {category}.{type} (e.g. transaction.succeeded, account_updater.updated). |

### Responses

**201** Webhook was created successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**409** A webhook with these details already exists for this merchant.

**422** Webhook limit reached. A maximum of 10 webhooks is allowed per merchant.

post/webhooks

### **Request samples**

Content type

application/json

{

  - "webhook_url": "string",
  - "description": "string",
  - "active": true,
  - "events": [
      
      - "string"
  - ]

}

### **Response samples**

  - ****201****

Content type

application/json

{

  - "id": 0,
  - "signature": "string",
  - "webhook_url": "string",
  - "description": "string",
  - "active": true,
  - "events": [
      
      - "string"
  - ]

}

## Delete a webhook

Delete a single webhook by ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The webhook ID. |

### Responses

**204** The webhook method was deleted successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The webhook was not found.

delete/webhooks

## Get a single webhook

Returns a single webhook by webhook ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The webhook ID. |

### Responses

**200** The webhook was returned successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The webhook was not found.

get/webhooks/{id}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "signature": "string",
  - "webhook_url": "string",
  - "description": "string",
  - "active": true,
  - "events": [
      
      - "string"
  - ]

}

## Update a webhook

Updates a single webhook by ID.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| idrequired | integer >= 1The webhook ID. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| webhook_url | string <= 255 characters ^https://The url of the webhook. |
| description | string [ 1 .. 255 ] charactersThe webhook description. |
| active | booleanDefault: trueThe status of the webhook |
| events | Array of strings or nullList of event names to subscribe to. Null means all events. Format: {category}.{type} (e.g. transaction.succeeded, account_updater.updated). |

### Responses

**200** The webhook was updated successfully.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The webhook was not found.

patch/webhooks/{id}

### **Request samples**

Content type

application/json

{

  - "webhook_url": "string",
  - "description": "string",
  - "active": true,
  - "events": [
      
      - "string"
  - ]

}

### **Response samples**

  - ****200****

Content type

application/json

{

  - "id": 0,
  - "signature": "string",
  - "webhook_url": "string",
  - "description": "string",
  - "active": true,
  - "events": [
      
      - "string"
  - ]

}

# Payment Pages

## Generate a payment link

Generate a payment link by pre-filling a payment page with the specified fields. A URL containing these pre-filled details will be returned. If the one_time_use property is set to true, a unique tracking key is included in the response to monitor the payment status.

**Note:** If any fields in the request body do not exist on the payment page, a 400 error will be returned.

Authorizations:

*BasicAuthentication*

##### path Parameters

|  |  |
| :-: | :-: |
| slugrequired | stringThe payment page slug. |

##### Request Body schema: application/json

|  |  |
| :-: | :-: |
| general_fields | object |
| billing_fields | object |
| shipping_fields | object |
| custom_fields | object |
| send_to | objectWhere to send the pay link to. |
| one_time_use | booleanDefault: falseIndicates whether the payment link should be single-use. When set to true, a unique tracking key is included in the response to monitor the payment status. |
| redirect_url | string^https:\\/\\/.*Optional URL to redirect the customer to after a successful payment.Query parameter key=<key> will be appended if one_time_use is set to true. |

### Responses

**200** Payment link was generated, but there were other failures with the request.

**201** Payment link was successfully generated.

**400** The request was invalid or missing required fields.

**401** Credentials are missing or invalid.

**404** The payment page was not found.

**415** 'Content-Type' must be 'application/json'.

post/payment-pages/generate-pay-link/{slug}

### **Request samples**

Content type

application/json

{

  - "general_fields": {
      
      - "invoice": {},
      - "company": {},
      - "po": {},
      - "email": {},
      - "phone": {},
      - "amount": {},
      - "description": {}
  - },
  - "billing_fields": {
      
      - "first_name": {},
      - "last_name": {},
      - "street": {},
      - "state": {},
      - "city": {},
      - "zip_code": {},
      - "country": {},
      - "phone": {}
  - },
  - "shipping_fields": {
      
      - "first_name": {},
      - "last_name": {},
      - "street": {},
      - "state": {},
      - "city": {},
      - "zip_code": {},
      - "country": {},
      - "phone": {}
  - },
  - "custom_fields": {
      
      - "custom1": {},
      - "custom2": {},
      - "custom3": {},
      - "custom4": {},
      - "custom5": {},
      - "custom6": {},
      - "custom7": {},
      - "custom8": {},
      - "custom9": {},
      - "custom10": {},
      - "custom11": {},
      - "custom12": {},
      - "custom13": {},
      - "custom14": {},
      - "custom15": {},
      - "custom16": {},
      - "custom17": {},
      - "custom18": {},
      - "custom19": {},
      - "custom20": {}
  - },
  - "send_to": {
      
      - "emails": [],
      - "sms": []
  - },
  - "one_time_use": false,
  - "redirect_url": "string"

}

### **Response samples**

  - ****200****
  - ****201****

Content type

application/json

{

  - "messages": [
      
      - "string"
  - ],
  - "payment_link": "string",
  - "key": "string"

}
