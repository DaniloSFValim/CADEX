-- =====================================================================
-- O CISP só consulta: não cria nem altera nada no CADEX.
--
-- As tabelas e as funções que gravam já exigem gestor, licenciador,
-- administrador ou a própria empresa (auditado em 17/12/2026). Faltava
-- uma porta: is_administrador() não olha o perfil, e a tela de contas só
-- oferece "administrador" ao perfil SECONSER, mas o banco aceitava um CISP
-- administrador, que então criaria contas e mudaria perfis. Agora só a
-- SECONSER (gestor) pode ser administradora, como a tela já dizia.
-- =====================================================================

alter table public.servidores
  add constraint servidores_administrador_so_gestor
  check (not administrador or papel = 'gestor');

comment on constraint servidores_administrador_so_gestor on public.servidores is
  'Só o perfil SECONSER (gestor) administra contas. O CISP só consulta.';
