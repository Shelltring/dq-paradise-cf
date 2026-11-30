-- Minimal MySQL dump fixture for conservative migration tests.
CREATE TABLE `dq_couple` (
  `id` bigint NOT NULL,
  `couple_name` varchar(32) NOT NULL,
  `detail` varchar(255) NOT NULL,
  `create_time` datetime NOT NULL,
  `update_time` datetime NOT NULL
);
INSERT INTO `dq_couple` (`id`, `couple_name`, `detail`, `create_time`, `update_time`) VALUES
(1314, '种团子', '好好生活', '2023-10-21 17:10:17', '2025-08-13 19:39:25');

CREATE TABLE `dq_user` (
  `id` bigint NOT NULL,
  `cid` bigint DEFAULT NULL,
  `nickname` varchar(32) NOT NULL,
  `email` varchar(64) NOT NULL,
  `password` varchar(255) NOT NULL,
  `salt` varchar(128) NOT NULL,
  `phone` varchar(15) DEFAULT NULL,
  `deleted` tinyint(1) NOT NULL DEFAULT '0',
  `create_time` datetime NOT NULL
);
INSERT INTO `dq_user` (`id`, `cid`, `nickname`, `email`, `password`, `salt`, `phone`, `deleted`, `create_time`) VALUES
(520, 1314, '小小神', 'a@example.test', 'secret-a', 'salt-a', '13800000000', 0, '2023-09-23 21:18:01'),
(521, 1314, '小胖子', 'b@example.test', 'secret-b', 'salt-b', '13900000000', 0, '2024-01-03 23:01:05');

CREATE TABLE `dq_bill_type` (
  `id` int unsigned NOT NULL,
  `cid` varchar(64) NOT NULL,
  `amount_type` tinyint(1) NOT NULL,
  `name` varchar(32) NOT NULL,
  `color` varchar(10) DEFAULT NULL,
  `deleted` tinyint(1) NOT NULL DEFAULT '0',
  `update_time` datetime DEFAULT NULL
);
INSERT INTO `dq_bill_type` (`id`, `cid`, `amount_type`, `name`, `color`, `deleted`, `update_time`) VALUES
(1, '1314', 0, '交通', 'red', 0, '2025-01-01 10:00:00'),
(2, '1314', 0, '交 通', 'blue', 0, '2025-01-02 10:00:00'),
(3, '1314', 1, '工资', '#ff1d16', 0, '2025-01-03 10:00:00'),
(4, '1314', 0, '停用', '', 1, '2025-01-04 10:00:00'),
(6, '520', 0, '错范围', '#1677FF', 0, '2025-01-06 10:00:00'),
(7, '1314', 1, '反向', '#25ccc0', 0, '2025-01-07 10:00:00');

CREATE TABLE `dq_bill` (
  `id` bigint NOT NULL,
  `cid` bigint DEFAULT NULL,
  `type` bigint NOT NULL,
  `amount_type` tinyint(1) NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `date` date NOT NULL,
  `detail` varchar(255) DEFAULT NULL,
  `pay_channel` varchar(10) NOT NULL,
  `creator` bigint DEFAULT NULL,
  `recycled` tinyint(1) DEFAULT '0',
  `create_time` datetime NOT NULL,
  `update_time` datetime NOT NULL
);
INSERT INTO `dq_bill` (`id`, `cid`, `type`, `amount_type`, `amount`, `date`, `detail`, `pay_channel`, `creator`, `recycled`, `create_time`, `update_time`) VALUES
(2099127318923644929, 1314, 1, 0, 12.34, '2026-01-05', '午饭, 王\'s \\ 面', '支付宝', 520, 0, '2026-01-05 10:00:00', '2026-01-05 10:00:00'),
(2099127318923644930, 1314, 1, 0, 12.34, '2026-01-05', '午饭, 王\'s \\ 面', '支付宝', 520, 0, '2026-01-05 10:00:00', '2026-01-05 10:00:00'),
(300, 1314, 1, 0, 5.00, '2026-01-06', '回收站', '微信', 520, 1, '2026-01-06 10:00:00', '2026-01-06 10:00:00'),
(301, 1314, 1, 0, 6.50, '2026-02-01', '-', '微信', 520, 0, '2026-02-01 10:00:00', '2026-02-01 10:00:00'),
(302, 1314, 4, 0, 7.00, '2026-01-07', '无', '现金', 520, 0, '2026-01-07 10:00:00', '2026-01-07 10:00:00'),
(303, 1314, 6, 0, 8.00, '2026-01-08', '作用域', '微信', 520, 0, '2026-01-08 10:00:00', '2026-01-08 10:00:00'),
(304, 1314, 7, 0, 9.00, '2026-01-09', '反向', '微信', 520, 0, '2026-01-09 10:00:00', '2026-01-09 10:00:00'),
(305, 1314, 999, 0, 10.00, '2026-01-10', '缺失', '微信', 520, 0, '2026-01-10 10:00:00', '2026-01-10 10:00:00'),
(309, 1314, 3, 1, 100.00, '2026-01-11', '工资', '银行', 521, 0, '2026-01-11 10:00:00', '2026-01-11 10:00:00'),
(310, 1314, 1, 0, 1.00, '2026-01-12', '测试', '微信', 520, 0, '2026-01-12 10:00:00', '2026-01-12 10:00:00');
