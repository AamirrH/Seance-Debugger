export interface SampleCrash {
  id: string;
  title: string;
  description: string;
  text: string;
}

export const SAMPLE_CRASHES: SampleCrash[] = [
  {
    id: "pool-exhaustion",
    title: "Connection Pool Exhaustion (Java)",
    description: "warehouse-service ran out of DB connections under load",
    text: `2024-10-31 23:58:01,042 INFO  com.example.warehouse.WarehouseService - Starting batch sync for 4200 orders
2024-10-31 23:58:01,217 INFO  com.example.warehouse.db.ConnectionPool - Pool size: 10, active: 10, idle: 0
2024-10-31 23:58:01,219 WARN  com.example.warehouse.db.ConnectionPool - Pool is saturated, waiting for connection (timeout=30s)
2024-10-31 23:58:01,220 WARN  com.example.warehouse.db.ConnectionPool - Pool is saturated, waiting for connection (timeout=30s)
2024-10-31 23:58:01,220 WARN  com.example.warehouse.db.ConnectionPool - Pool is saturated, waiting for connection (timeout=30s)
2024-10-31 23:58:31,220 ERROR com.example.warehouse.db.ConnectionPool - Connection pool exhausted after 30000ms
2024-10-31 23:58:31,221 ERROR com.example.warehouse.WarehouseService - Failed to acquire database connection
java.sql.SQLTimeoutException: Timeout waiting for connection from pool
	at com.zaxxer.hikari.pool.HikariPool.getConnection(HikariPool.java:213)
	at com.zaxxer.hikari.HikariDataSource.getConnection(HikariDataSource.java:100)
	at com.example.warehouse.db.OrderRepository.findPending(OrderRepository.java:87)
	at com.example.warehouse.WarehouseService.syncOrders(WarehouseService.java:134)
	at com.example.warehouse.WarehouseService.runBatch(WarehouseService.java:98)
Caused by: java.util.concurrent.TimeoutException: Timeout waiting for idle connection
	at com.zaxxer.hikari.pool.HikariPool.throwPoolExhaustedException(HikariPool.java:667)
2024-10-31 23:58:31,350 ERROR com.example.warehouse.WarehouseService - Batch sync aborted. 4200 orders unprocessed.
2024-10-31 23:58:31,351 FATAL com.example.warehouse.WarehouseService - Unrecoverable error, shutting down
`,
  },
  {
    id: "null-reference",
    title: "Null Reference After Deploy (Node.js)",
    description: "payment-service crashed on nil config after hot deploy",
    text: `[2024-10-31T22:14:00.001Z] [INFO] (payment-service): New deployment detected, reloading config
[2024-10-31T22:14:00.045Z] [INFO] (payment-service): Config module reloaded
[2024-10-31T22:14:00.046Z] [WARN] (payment-service): Gateway config key "stripe" missing from new config
[2024-10-31T22:14:00.890Z] [INFO] (payment-service): Processing payment request id=TXN-98821
[2024-10-31T22:14:00.891Z] [ERROR] (payment-service): TypeError: Cannot read properties of undefined (reading 'secretKey')
    at PaymentGateway.charge (/app/src/gateways/stripe.js:42:31)
    at PaymentService.processPayment (/app/src/services/payment.js:88:22)
    at async PaymentController.handleCharge (/app/src/controllers/payment.js:34:5)
[2024-10-31T22:14:00.892Z] [ERROR] (payment-service): Payment failed for TXN-98821 — gateway not initialised
[2024-10-31T22:14:00.893Z] [ERROR] (payment-service): TypeError: Cannot read properties of undefined (reading 'secretKey')
    at PaymentGateway.charge (/app/src/gateways/stripe.js:42:31)
[2024-10-31T22:14:00.894Z] [ERROR] (payment-service): TypeError: Cannot read properties of undefined (reading 'secretKey')
    at PaymentGateway.charge (/app/src/gateways/stripe.js:42:31)
[2024-10-31T22:14:00.895Z] [FATAL] (payment-service): Too many consecutive failures (3), circuit breaker open
[2024-10-31T22:14:00.896Z] [FATAL] (payment-service): Service entering degraded mode
`,
  },
  {
    id: "out-of-memory",
    title: "Out of Memory (Python)",
    description: "ml-inference-service exhausted heap during batch prediction",
    text: `2024-10-31 21:05:00,100 - ml-inference - INFO - Loading model checkpoint v3.2.1 (4.1 GB)
2024-10-31 21:05:12,440 - ml-inference - INFO - Model loaded successfully
2024-10-31 21:05:12,441 - ml-inference - INFO - Starting batch prediction job batch_id=B-20241031-005 items=50000
2024-10-31 21:05:30,002 - ml-inference - WARNING - Memory usage at 78% (12.4 GB / 16 GB)
2024-10-31 21:05:45,118 - ml-inference - WARNING - Memory usage at 91% (14.6 GB / 16 GB)
2024-10-31 21:05:58,773 - ml-inference - ERROR - Memory usage critical: 98% (15.7 GB / 16 GB)
2024-10-31 21:06:03,001 - ml-inference - ERROR - Failed to allocate tensor of size [512, 768, 1024]
Traceback (most recent call last):
  File "/app/inference/batch_runner.py", line 112, in run_batch
    outputs = model.predict(batch_tensor)
  File "/app/inference/model.py", line 87, in predict
    hidden = self.encoder(inputs)
  File "/app/inference/encoder.py", line 54, in forward
    attn = torch.matmul(q, k.transpose(-2, -1))
MemoryError: Cannot allocate tensor of size [512, 768, 1024]: out of memory
2024-10-31 21:06:03,002 - ml-inference - CRITICAL - Unhandled exception in batch worker, batch B-20241031-005 failed
2024-10-31 21:06:03,003 - ml-inference - CRITICAL - Process terminating due to MemoryError
`,
  },
];
