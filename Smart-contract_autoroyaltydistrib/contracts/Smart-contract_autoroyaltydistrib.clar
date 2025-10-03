;; Automated Royalty Distribution Smart Contract
;; Uses manual trigger mechanism for distribution

;; Constants
(define-constant contract-owner tx-sender)
(define-constant err-owner-only (err u100))
(define-constant err-not-found (err u101))
(define-constant err-already-exists (err u102))
(define-constant err-insufficient-balance (err u103))
(define-constant err-invalid-percentage (err u104))
(define-constant err-zero-amount (err u105))
(define-constant err-no-recipients (err u106))

;; Data Variables
(define-data-var total-revenue uint u0)
(define-data-var distribution-counter uint u0)
(define-data-var minimum-distribution-amount uint u1000000) ;; 1 STX in microSTX

;; Data Maps
(define-map recipients 
  principal 
  {
    percentage: uint,
    total-received: uint,
    active: bool
  }
)

(define-map revenue-sources
  {source-id: uint}
  {
    name: (string-ascii 50),
    amount: uint,
    timestamp: uint,
    distributed: bool
  }
)

(define-map distribution-history
  {distribution-id: uint}
  {
    amount: uint,
    recipients-count: uint,
    timestamp: uint
  }
)

(define-data-var next-source-id uint u0)
(define-data-var recipient-count uint u0)

;; Private Functions
(define-private (get-percentage-amount (total uint) (percentage uint))
  (/ (* total percentage) u100)
)

;; Read-Only Functions
(define-read-only (get-recipient-info (recipient principal))
  (map-get? recipients recipient)
)

(define-read-only (get-total-revenue)
  (var-get total-revenue)
)

(define-read-only (get-distribution-count)
  (var-get distribution-counter)
)

(define-read-only (get-contract-balance)
  (stx-get-balance (as-contract tx-sender))
)

(define-read-only (get-revenue-source (source-id uint))
  (map-get? revenue-sources {source-id: source-id})
)

(define-read-only (get-distribution-history (distribution-id uint))
  (map-get? distribution-history {distribution-id: distribution-id})
)

(define-read-only (get-minimum-distribution-amount)
  (var-get minimum-distribution-amount)
)

;; Public Functions

;; Add a new recipient with their percentage share
(define-public (add-recipient (recipient principal) (percentage uint))
  (begin
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    (asserts! (<= percentage u100) err-invalid-percentage)
    (asserts! (is-none (map-get? recipients recipient)) err-already-exists)
    
    (map-set recipients recipient {
      percentage: percentage,
      total-received: u0,
      active: true
    })
    
    (var-set recipient-count (+ (var-get recipient-count) u1))
    (ok true)
  )
)

;; Update recipient percentage
(define-public (update-recipient-percentage (recipient principal) (new-percentage uint))
  (let ((recipient-data (unwrap! (map-get? recipients recipient) err-not-found)))
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    (asserts! (<= new-percentage u100) err-invalid-percentage)
    
    (map-set recipients recipient (merge recipient-data {percentage: new-percentage}))
    (ok true)
  )
)

;; Deactivate a recipient
(define-public (deactivate-recipient (recipient principal))
  (let ((recipient-data (unwrap! (map-get? recipients recipient) err-not-found)))
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    
    (map-set recipients recipient (merge recipient-data {active: false}))
    (ok true)
  )
)

;; Activate a recipient
(define-public (activate-recipient (recipient principal))
  (let ((recipient-data (unwrap! (map-get? recipients recipient) err-not-found)))
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    
    (map-set recipients recipient (merge recipient-data {active: true}))
    (ok true)
  )
)

;; Record revenue from a source
(define-public (record-revenue (source-name (string-ascii 50)) (amount uint))
  (let ((source-id (var-get next-source-id)))
    (asserts! (> amount u0) err-zero-amount)
    
    (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
    
    (map-set revenue-sources {source-id: source-id} {
      name: source-name,
      amount: amount,
      timestamp: (var-get distribution-counter),
      distributed: false
    })
    
    (var-set total-revenue (+ (var-get total-revenue) amount))
    (var-set next-source-id (+ source-id u1))
    (ok source-id)
  )
)

;; Distribute to a single recipient
(define-private (distribute-to-recipient (recipient principal) (amount uint))
  (let ((recipient-data (unwrap! (map-get? recipients recipient) err-not-found)))
    (if (get active recipient-data)
      (let ((share (get-percentage-amount amount (get percentage recipient-data))))
        (if (> share u0)
          (begin
            (try! (as-contract (stx-transfer? share tx-sender recipient)))
            (map-set recipients recipient (merge recipient-data {
              total-received: (+ (get total-received recipient-data) share)
            }))
            (ok share)
          )
          (ok u0)
        )
      )
      (ok u0)
    )
  )
)

;; Manual distribution trigger
(define-public (trigger-distribution (recipients-list (list 20 principal)))
  (let (
    (balance (stx-get-balance (as-contract tx-sender)))
    (distribution-id (var-get distribution-counter))
  )
    (asserts! (>= balance (var-get minimum-distribution-amount)) err-insufficient-balance)
    (asserts! (> (len recipients-list) u0) err-no-recipients)
    
    ;; Distribute to all recipients in the list
    (map distribute-to-recipient recipients-list (list balance balance balance balance balance balance balance balance balance balance balance balance balance balance balance balance balance balance balance balance))
    
    ;; Record distribution history
    (map-set distribution-history {distribution-id: distribution-id} {
      amount: balance,
      recipients-count: (len recipients-list),
      timestamp: distribution-id
    })
    
    (var-set distribution-counter (+ distribution-id u1))
    (ok distribution-id)
  )
)

;; Set minimum distribution amount
(define-public (set-minimum-distribution-amount (amount uint))
  (begin
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    (var-set minimum-distribution-amount amount)
    (ok true)
  )
)

;; Emergency withdrawal (owner only)
(define-public (emergency-withdraw (amount uint) (recipient principal))
  (begin
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    (as-contract (stx-transfer? amount tx-sender recipient))
  )
)