window.orderFulfillmentLabel = function (status) {
  const labels = new Map([
    ['awaiting_payment', 'Awaiting payment'],
    ['awaiting_seller_shipment', 'Waiting for seller to ship'],
    ['inbound', 'On the way to QC'],
    ['awaiting_qc', 'At the hub · awaiting QC'],
    ['ready_to_ship', 'Passed QC · ready to ship'],
    ['outbound', 'On the way to buyer'],
    ['completed', 'Completed'],
    ['qc_failed', 'Did not pass QC'],
    ['return_in_transit', 'Returning to seller'],
    ['returned', 'Returned to seller'],
    ['cancelled', 'Cancelled'],
  ]);
  return labels.get(status) || 'Status unavailable';
};
